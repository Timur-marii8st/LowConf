import { defineConfig } from '@playwright/test';

// Avoid attaching DOM snapshots to failures in the synthetic browser suite.
process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1';

const executablePath = process.env.LOVCONF_CHROMIUM_PATH;

export default defineConfig({
  testDir: './specs',
  outputDir: './test-results',
  reporter: 'list',
  use: {
    browserName: 'chromium',
    serviceWorkers: 'block',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      args: [
        '--disable-background-networking',
        '--disable-quic',
        '--disable-sync',
        '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
        '--host-resolver-rules=MAP * ~NOTFOUND',
        '--proxy-server=http://127.0.0.1:9',
        '--proxy-bypass-list=<-loopback>',
      ],
    },
  },
});
