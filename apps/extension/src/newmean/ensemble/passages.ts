export type Span = { start: number; end: number };
type Window = Span & { scope?: Span; paired?: true };
const size = 512;
const overlap = 128;

// Offsets refer to unmodified UTF-16. A hit in a long sentence masks its whole
// scope, even if a model window ends in the middle of a name or number.
function* sentences(text: string): Generator<Window> {
  let from = 0;
  for (const boundary of text.matchAll(/[;!?。]|\.(?=\s|$)|[\r\n\u2028\u2029]+|$/gu)) {
    const stop = boundary.index + boundary[0].length;
    const raw = text.slice(from, stop);
    const trimmed = raw.trim();
    const start = from + raw.length - raw.trimStart().length;
    from = stop;
    if (!trimmed) continue;
    const end = start + trimmed.length;
    if (trimmed.length <= size) {
      yield { start, end };
      continue;
    }
    let offset = start;
    while (offset < end) {
      let limit = Math.min(end, offset + size);
      if ((text.codePointAt(limit - 1) ?? 0) > 0xffff) limit--;
      yield { start: offset, end: limit, scope: { start, end } };
      if (limit === end) break;
      offset = limit - overlap;
      if ((text.codePointAt(offset - 1) ?? 0) > 0xffff) offset--;
    }
  }
}

// A heading is optional context. Always yield its following fact independently.
export function* passages(text: string): Generator<Window> {
  let previous: Span | undefined;
  for (const span of sentences(text)) {
    yield span;
    if (previous && !span.scope && span.end - previous.start <= 320) {
      const heading = previous.end - previous.start <= 80 && text[previous.end - 1] === ':';
      if (heading || !/[\r\n\u2028\u2029]/u.test(text.slice(previous.end, span.start))) {
        yield { start: previous.start, end: span.end, paired: true };
      }
    }
    previous = span.scope ? undefined : span;
  }
}
