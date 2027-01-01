import { createExperimentalAdapter } from '../src/adapters/experimental';
import { sites } from '../src/adapters/experimental/sites';
import { startContent } from '../src/gate/content';
import { screen } from '../src/newmean/automatic/client';

export default defineContentScript({
  matches: Object.values(sites).map(origin => origin + '/*'),
  allFrames: false,
  runAt: 'document_start',
  main(ctx) {
    if (import.meta.env.LOVCONF_NER_ENABLED !== true) return;
    const site = (Object.keys(sites) as (keyof typeof sites)[]).find(id => sites[id] === location.origin);
    if (site) startContent(ctx, createExperimentalAdapter(site), screen);
  },
});
