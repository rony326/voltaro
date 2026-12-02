import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import config from '../../app.config.json' with { type: 'json' };
import { CSP } from '../shared/src/csp.ts';

const target = process.env.SERVER_URL ?? 'http://127.0.0.1:3001';
const proxy = { '/api': { target }, '^/s/': { target }, '/ws': { target, ws: true } };

const manifest = JSON.stringify({
  name: config.displayName, short_name: config.displayName, lang: 'de-CH', start_url: '/', display: 'standalone', background_color: '#f3f4f1', theme_color: '#14342b',
  icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
});

export default defineConfig({
  plugins: [react(), { name: 'titel', transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', config.displayName), generateBundle() { this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: manifest }); } }],
  server: { port: 5173, strictPort: true, proxy },
  preview: { port: 4173, strictPort: true, proxy, headers: { 'content-security-policy': CSP } },
  build: { target: 'es2022', assetsInlineLimit: 0, rolldownOptions: { output: { codeSplitting: false } } },
});
