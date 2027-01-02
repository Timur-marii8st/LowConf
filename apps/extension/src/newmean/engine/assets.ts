import type { Label } from '../vendor/types.js';

export const MAX_HITS = 256;
const digests = {
  'encoder.bin': '7070fcafc822e35a5f76b843bc5be051d8ececd93b2eb9b86eb9c9ac12f4ffa6',
  'model_q4e.onnx': 'a84ba05d2e98e51c6d1a10cc898285862e98c02e1c5604f0a1be0e367e46c6ad',
  'tokenizer.web.json': '11838f41d00124e43170c8f4e6d025ac5ea301ffee40bc0508b1a412c4fbf11d',
};

// Classifier row order in pii-medium 1.1.0.
export const labels: Label[] = [
  'PERSON', 'PERSON_L2', 'EMAIL', 'PHONE', 'ADDRESS', 'ID_NUMBER', 'FINANCIAL',
  'ORG', 'USERNAME', 'URL', 'URL_L2', 'DATE_OF_BIRTH', 'SECRET',
];
export const tags = ['O', ...labels.flatMap(label => [`B-${label}`, `I-${label}`])];

export async function loadAsset(name: keyof typeof digests): Promise<ArrayBuffer> {
  const { origin } = self.location;
  if (!/^chrome-extension:\/\/[a-p]{32}$/.test(origin)) throw new Error();
  const directory = name === 'encoder.bin' ? 'rubert' : 'newmean';
  const response = await fetch(`${origin}/${directory}/${name}`, {
    mode: 'same-origin', redirect: 'error', credentials: 'omit', cache: 'no-store',
  });
  if (!response.ok) throw new Error();
  const bytes = await response.arrayBuffer();
  return verifyBytes(name, bytes);
}

export async function verifyBytes(name: keyof typeof digests, bytes: ArrayBuffer) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
  if (hex !== digests[name]) throw new Error();
  return bytes;
}

export function isBoundary(text: string, offset: number): boolean {
  // A supplementary code point starting immediately before this offset straddles it.
  return Number.isInteger(offset) && offset >= 0 && offset <= text.length &&
    (text.codePointAt(offset - 1) ?? 0) <= 0xffff;
}
