import { build } from 'esbuild';
await build({ entryPoints: ['src/main.ts', 'src/cli.ts'], outdir: 'dist', bundle: true, platform: 'node', format: 'esm', target: 'node22', sourcemap: true, splitting: true, external: ['@node-rs/argon2', 'pg-native'],
  banner: { js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);" } });
