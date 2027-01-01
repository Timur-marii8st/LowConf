import { infer } from '../automatic/infer';

self.addEventListener('message', ({ data }: MessageEvent<unknown>) => {
  void infer(data).then(result => self.postMessage(result), () => self.postMessage(null));
});
