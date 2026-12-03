import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true, watch: null, ws: false },
});
try {
  await server.ssrLoadModule('/tests/evaluation/reports/a12-evaluate.ts');
} finally {
  await server.close();
}
