import { createAdapter } from '../src/adapters/chatgpt';
import { startContent } from '../src/gate/content';

export default defineContentScript({
  matches: ['https://chatgpt.com/*'],
  allFrames: false,
  runAt: 'document_start',
  main: (ctx) => startContent(ctx, createAdapter()),
});
