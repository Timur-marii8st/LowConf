import { scanLocal } from './scan';

self.addEventListener('message', async ({ data }: MessageEvent<unknown>) => {
  const reply = await scanLocal(data);
  self.postMessage(reply);
  self.close();
}, { once: true });
