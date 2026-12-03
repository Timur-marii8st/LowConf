import { spawnSync } from 'node:child_process';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const cli = fileURLToPath(import.meta.resolve('@playwright/test/cli'));
const config = fileURLToPath(new URL('./playwright.config.ts', import.meta.url));
const { error, status } = spawnSync(process.execPath, [
  cli, 'test', '--config', config, ...process.argv.slice(2),
], {
  cwd: new URL('../../', import.meta.url),
  stdio: 'inherit',
});

if (error) process.stderr.write(`${error.message}\n`);
process.exitCode = status ?? 1;
