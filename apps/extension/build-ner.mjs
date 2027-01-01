import { build } from 'wxt';

// Separate artifact. The regular MV3 build has no model or WASM capability.
await build({
  browser: 'chrome',
  manifestVersion: 3,
  mode: 'production',
  outDir: '.output/ner',
  outDirTemplate: '{{browser}}-mv{{manifestVersion}}',
  publicDir: 'ner-assets',
  manifest: {
    name: 'LovConf · NewMean',
    permissions: ['offscreen'],
    content_security_policy: {
      extension_pages: "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
    },
  },
  vite: () => ({
    define: { 'import.meta.env.LOVCONF_NER_ENABLED': 'true' },
    worker: { format: 'es' },
  }),
});
