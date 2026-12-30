import type { Window } from '../vendor/decode.js';

// Identical token sequences have identical logits. Never share keys across scans.
export function uniqueWindows(windows: Window[]) {
  const unique: Window[] = [];
  const indices = new Map<string, number>();
  const positions = windows.map(window => {
    const key = window.ids.join(',');
    const found = indices.get(key);
    if (found !== undefined) return found;
    indices.set(key, unique.length);
    return unique.push(window) - 1;
  });
  return { unique, positions };
}
