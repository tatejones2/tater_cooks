// Bundle the API (and the shared package) into a single ESM file for production.
import { build } from 'esbuild';

await build({
  entryPoints: { server: 'src/server.ts', 'hash-password': 'src/security/hash-password.ts', seed: 'src/db/seed.ts', backup: 'src/db/backup.ts' },
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  packages: 'external',
  // @mise/shared is TypeScript source in this repo, so bundle it in rather than leaving it external.
  plugins: [
    {
      name: 'bundle-shared',
      setup(b) {
        b.onResolve({ filter: /^@mise\/shared$/ }, () => ({ path: new URL('../../packages/shared/src/index.ts', import.meta.url).pathname }));
      },
    },
  ],
  banner: { js: '// Mise API — built with esbuild' },
  logLevel: 'info',
});
