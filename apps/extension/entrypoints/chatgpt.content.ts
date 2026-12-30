import { createExperimentalAdapter } from '../src/adapters/experimental';
import { screen } from '../src/newmean/automatic/client';
import { createAdapter } from '../src/adapters/chatgpt';
import { startContent } from '../src/gate/content';

export default defineContentScript({
  matches: ['https://chatgpt.com/*'],
  allFrames: false,
  runAt: 'document_start',
  main: (ctx) => import.meta.env.LOVCONF_NER_ENABLED === true
    ? startContent(ctx, createExperimentalAdapter('chatgpt'), screen)
    : startContent(ctx, createAdapter()),
});
