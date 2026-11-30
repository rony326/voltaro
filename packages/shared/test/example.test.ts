import fs from 'node:fs';
import { expect, it } from 'vitest';
import * as S from '../src';

it('das Beispielprojekt ist lesbar und ohne Hinweise', () => {
  const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync('examples/beispiel.voltaro')));
  expect(S.checkIndex(S.readIndex(docs.index))).toEqual([]);
  expect([docs.locations.size, docs.pages.size]).toEqual([2, 3]);
  const symbols = S.readSymbols(docs.index);
  const devices = new Map([...docs.locations.values()].flatMap((d) => [...S.readDevices(d)]));
  for (const page of docs.pages.values()) expect(S.checkPage(S.readPage(page), symbols, devices)).toEqual([]);
});
