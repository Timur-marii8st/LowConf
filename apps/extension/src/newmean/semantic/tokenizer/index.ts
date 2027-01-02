import { MAX_PIECE, PACKED } from './vocab.js';

const SPECIAL = ['[PAD]', '[UNK]', '[CLS]', '[SEP]', '[MASK]'];
const UNK = 1;
const MAX_WORD = 100;
export const CLS = 2;
export const SEP = 3;

let dictionary: Map<string, number> | undefined;
function vocabulary(): Map<string, number> {
  if (!dictionary) {
    const ids = new Map<string, number>();
    PACKED.split(' ').forEach((piece, id) => ids.set(piece, id));
    dictionary = ids;
  }
  return dictionary;
}

// BertNormalizer + BertPreTokenizer. ASCII symbols also count as punctuation.
const PUNCTUATION = /[!-/:-@\x5B-\x60{-~\p{P}]/u;
const CJK = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\u{20000}-\u{2A6DF}\u{2A700}-\u{2B73F}\u{2B740}-\u{2B81F}\u{2B820}-\u{2CEAF}\u{2F800}-\u{2FA1F}]/u;

function wordPiece(word: string, ids: Map<string, number>, output: number[]): void {
  // All pieces in this vocabulary are BMP. Any non-BMP word also maps to UNK.
  if (word.length > MAX_WORD) {
    output.push(UNK);
    return;
  }
  const checkpoint = output.length;
  let start = 0;
  while (start < word.length) {
    const prefix = start === 0 ? '' : '##';
    let end = Math.min(word.length, start + MAX_PIECE - prefix.length);
    while (end > start) {
      const id = ids.get(prefix + word.slice(start, end));
      if (id !== undefined) {
        output.push(id);
        break;
      }
      end--;
    }
    if (end === start) {
      // WordPiece rejects the entire word when even one suffix is unknown.
      output.length = checkpoint;
      output.push(UNK);
      return;
    }
    start = end;
  }
}

/** Cased RuBERT-tiny2 IDs. The caller adds framing tokens and selects windows. */
export function encode(text: string): number[] {
  const output: number[] = [];
  if (!text) return output;
  const ids = vocabulary();
  let word = '';
  function flush() {
    if (word) wordPiece(word, ids, output);
    word = '';
  }
  for (let index = 0; index < text.length;) {
    // Hugging Face recognizes literal added tokens before cleaning the input.
    if (text[index] === '[') {
      const id = SPECIAL.findIndex(token => text.startsWith(token, index));
      if (id >= 0) {
        flush();
        output.push(id);
        index += SPECIAL[id]!.length;
        continue;
      }
    }
    const char = String.fromCodePoint(text.codePointAt(index)!);
    index += char.length;
    if (char === '\t' || char === '\n' || char === '\r') {
      flush();
    } else if (/[\p{Cc}\p{Cf}\p{Co}\p{Cs}\uFFFD]/u.test(char)) {
      continue;
    } else if (/\p{White_Space}/u.test(char)) {
      flush();
    } else if (PUNCTUATION.test(char) || CJK.test(char)) {
      flush();
      output.push(ids.get(char) ?? UNK);
    } else if (word.length <= MAX_WORD) {
      word += char;
    }
  }
  flush();
  return output;
}
