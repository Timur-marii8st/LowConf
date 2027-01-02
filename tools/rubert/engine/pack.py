"""Pack the frozen MIT cointegrated/rubert-tiny2 encoder, revision
e8ed3b0c8bbf4fb6984c3de043bf7d2f4e5969ae. Requires Python + NumPy.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[3]
TARGET = ROOT / 'apps/extension/ner-assets/rubert/encoder.bin'
SHA = '26ebb6db2a68593c54c74902d7a74f332da66297693f965cc9f1b0af4abf3894'


def load(source):
    raw = source.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SHA:
        raise ValueError('unexpected model revision')
    data = 8 + int.from_bytes(raw[:8], 'little')
    header = json.loads(raw[8:data])
    return {
        name.removeprefix('bert.'): np.frombuffer(
            raw, '<f4', (end - start) // 4, data + start
        ).reshape(tensor['shape'])
        for name, tensor in header.items() if tensor.get('dtype') == 'F32'
        for start, end in [tensor['data_offsets']]
    }


def pack(t, out):
    # File layout matches the Packed struct. No pooler or language model head.
    def floats(array):
        out.write(array.astype('<f4', copy=False).tobytes())

    def matrix(name):
        weights = t[name + '.weight']
        scales = np.abs(weights).max(axis=1) / np.float32(127)
        scales[scales == 0] = 1
        floats(scales)
        out.write(np.rint(weights / scales[:, None]).astype('int8').tobytes())

    def norm(name):
        floats(t[name + '.weight'])
        floats(t[name + '.bias'])

    out.write(b'RBT2')
    matrix('embeddings.word_embeddings')
    floats(t['embeddings.position_embeddings.weight'][:128])
    floats(t['embeddings.token_type_embeddings.weight'][0])
    norm('embeddings.LayerNorm')
    for i in range(3):
        prefix = f'encoder.layer.{i}.'
        for part in ('attention.self.query', 'attention.self.key', 'attention.self.value',
                     'attention.output.dense', 'intermediate.dense', 'output.dense'):
            matrix(prefix + part)
            floats(t[prefix + part + '.bias'])
        norm(prefix + 'attention.output.LayerNorm')
        norm(prefix + 'output.LayerNorm')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='path to model.safetensors')
    args = parser.parse_args()
    tensors = load(args.source)
    TARGET.parent.mkdir(exist_ok=True, parents=True)
    with TARGET.open('wb') as output:
        pack(tensors, output)
    print(TARGET.stat().st_size, hashlib.sha256(TARGET.read_bytes()).hexdigest())
