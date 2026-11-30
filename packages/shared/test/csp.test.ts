import fs from 'node:fs';
import { expect, it } from 'vitest';
import { CSP } from '../src';

it('nginx liefert dieselbe CSP wie der Server', () => {
  expect(fs.readFileSync('deploy/nginx.conf', 'utf8')).toContain(`"${CSP}"`);
});
