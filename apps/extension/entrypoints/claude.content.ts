import { createAdapter } from '../src/adapters/claude';
import { startContent } from '../src/gate/content';

export default defineContentScript({
  matches: ['https://claude.ai/*'],
  allFrames: false,
  runAt: 'document_start',
  main: (ctx) => startContent(ctx, createAdapter()),
});
