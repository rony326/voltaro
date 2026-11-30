import fs from 'node:fs';
import { build } from 'esbuild';
fs.rmSync('dist', { recursive: true, force: true });
await build({ entryPoints: ['src/main.ts', 'src/cli.ts', 'src/pdf-worker.ts', 'src/review-worker.ts'], outdir: 'dist', bundle: true, platform: 'node', format: 'esm', target: 'node22', sourcemap: true, splitting: true,
  external: ['@node-rs/argon2', 'pg-native', 'pdfkit'],
  banner: { js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);" } });
fs.cpSync('../shared/fonts', 'dist/fonts', { recursive: true });
fs.cpSync('../../examples', 'dist/examples', { recursive: true });
