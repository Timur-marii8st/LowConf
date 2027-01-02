"""Cross-check actual packaged WASM and weights on synthetic ID sequences only."""
import argparse
import math
from pathlib import Path
import subprocess

import numpy as np

from pack import ROOT, load


def reference(t, ids):
    def norm(x, name):
        centered = x - x.mean(axis=-1, keepdims=True)
        var = (centered**2).mean(axis=-1, keepdims=True)
        return centered / np.sqrt(var + 1e-12) * t[name + '.weight'] + t[name + '.bias']

    n = len(ids)
    x = norm(t['embeddings.word_embeddings.weight'][ids]
             + t['embeddings.token_type_embeddings.weight'][0]
             + t['embeddings.position_embeddings.weight'][:n], 'embeddings.LayerNorm')

    def dense(x, name):
        return x @ t[prefix + name + '.weight'].T + t[prefix + name + '.bias']

    def heads(name):
        return dense(x, 'attention.self.' + name).reshape(n, 12, 26).transpose(1, 0, 2)

    for i in range(3):
        prefix = f'encoder.layer.{i}.'
        logits = heads('query') @ heads('key').transpose(0, 2, 1) / math.sqrt(26)
        a = np.exp(logits - logits.max(axis=-1, keepdims=True))
        context = ((a / a.sum(axis=-1, keepdims=True)) @ heads('value'))
        context = context.transpose(1, 0, 2).reshape(n, 312)
        x = norm(x + dense(context, 'attention.output.dense'), prefix + 'attention.output.LayerNorm')
        h = dense(x, 'intermediate.dense')
        h = h * 0.5 * (1 + np.vectorize(math.erf, otypes=[np.float32])(h / math.sqrt(2)))
        x = norm(x + dense(h, 'output.dense'), prefix + 'output.LayerNorm')
    return x[0] / np.linalg.norm(x[0])


def main(source):
    lengths = (3, 5, 6, 11, 16, 31, 64, 127, 128)
    batches = [[2, *[((i + 1) * 7919) % 83828 for i in range(n-3)], 83827, 3] for n in lengths]
    # Compare in memory. Emit only aggregate metrics, never samples or vectors.
    process = subprocess.run(['node', '--input-type=module', '-e', """
        import {createEncoder} from './apps/extension/src/newmean/semantic/encoder/index.ts';
        import {readFileSync} from 'node:fs';
        const bytes = readFileSync('apps/extension/ner-assets/rubert/encoder.bin');
        const encoder = await createEncoder(bytes.buffer);
        for (const ids of JSON.parse(readFileSync(0,'utf8'))) {
            process.stdout.write(new Uint8Array(encoder.embed(ids).buffer));
        }
    """], cwd=ROOT, input=str(batches).encode(), stdout=subprocess.PIPE, check=True)
    actual = np.frombuffer(process.stdout, '<f4').reshape(len(batches), 312)
    t = load(source)
    fp32 = np.stack([reference(t, ids) for ids in batches])
    for name in list(t):
        if name == 'embeddings.word_embeddings.weight' or (
                name.startswith('encoder.') and t[name].ndim == 2):
            w = t[name]
            scale = np.abs(w).max(axis=1, keepdims=True) / 127
            scale[scale == 0] = 1
            t[name] = np.rint(w / scale) * scale
    q8 = np.stack([reference(t, ids) for ids in batches])
    cosine = (actual * fp32).sum(axis=1) / (np.linalg.norm(actual, axis=1)
                                           * np.linalg.norm(fp32, axis=1))
    error = np.max(np.abs(actual - q8))
    print(f'{len(batches)} cases, min FP32 cosine {cosine.min():.7f}, max Q8 error {error:.3g}')
    if not (cosine.min() > 0.99 and error < 1e-5):
        raise SystemExit('reference check failed')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='path to model.safetensors')
    main(parser.parse_args().source)
