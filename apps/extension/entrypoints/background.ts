import { startBackground } from '../src/gate/background';
import { infer } from '../src/newmean/automatic/infer';

export default defineBackground(() => {
  startBackground(import.meta.env.LOVCONF_NER_ENABLED === true ? infer : undefined);
});
