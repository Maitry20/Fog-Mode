// Bundles each Lambda into dist/<name>/index.mjs. The shared engine is pulled in from ../frontend/src/sim.
import { build } from 'esbuild';
import { rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
const fns = { api: 'src/handlers/api.ts', events: 'src/handlers/events.ts' };
for (const [name, entry] of Object.entries(fns)) {
  await build({
    entryPoints: [entry],
    outfile: `dist/${name}/index.mjs`,
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    minify: false,
    sourcemap: 'inline',
    // AWS SDK v3 ships with the nodejs22.x runtime.
    external: ['@aws-sdk/*'],
    banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
  });
  console.log(`built dist/${name}/index.mjs`);
}
