import { expect, it } from 'vitest';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { APP } from '../src';

it('verwendet den Produktnamen im Quellcode nur über app.config.json', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'packages/*/src'], { encoding: 'utf8' }).split('\n').filter((f) => f && fs.existsSync(f));
  const hits = files.filter((f) => fs.readFileSync(f, 'utf8').replace(/@[a-z-]+\/(shared|server|client)/g, '').toLowerCase().includes(APP.id));
  expect(hits).toEqual([]);
});
