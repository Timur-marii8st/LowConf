import { inferSemantic } from '../src/newmean/semantic/infer';
import { startBackground } from '../src/gate/background';
import { acceptParallelPort, inferParallel } from '../src/newmean/parallel';
import { infer } from '../src/newmean/automatic/infer';

export default defineBackground(() => {
  if (import.meta.env.LOVCONF_NER_ENABLED === true) {
    startBackground(infer, { acceptParallelPort, inferParallel }, inferSemantic);
  } else startBackground();
});
