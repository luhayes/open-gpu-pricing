import { chmod, copyFile, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const out = new URL('../dist/', import.meta.url);
const repo = new URL('../../', import.meta.url);
await rm(out, { recursive: true, force: true });
await build({
  absWorkingDir: fileURLToPath(new URL('../', import.meta.url)),
  entryPoints: ['src/index.ts', 'src/data.ts', 'src/pricing.ts', 'src/live.ts'],
  outdir: 'dist', platform: 'node', target: 'node22', format: 'esm',
  bundle: true, packages: 'external', splitting: true,
});
await mkdir(new URL('data/history/', out), { recursive: true });
for (const file of ['LICENSE', 'data/LICENSE', 'data/latest-daily-min.json', 'data/history/daily-min-history.csv']) {
  await copyFile(new URL(file, repo), new URL(file, out));
}
await chmod(new URL('index.js', out), 0o755);
