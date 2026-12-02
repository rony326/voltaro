import { expect, it } from 'vitest';
import { deviceBox, LIBRARY, symbolSchema, type SymbolDef } from '@voltaro/shared';
import { buildSymbol, draftFromBox, draftFromSymbol, emptyDraft } from '../src/symbol-draft';

it('ein zum Bearbeiten geöffnetes Bibliothekssymbol behält seine Pfadmitte', () => {
  const ls = LIBRARY.find((s) => s.id === 'basis:ls-3p-nt')!;
  expect(ls.pathX).toBe(0);
  const built = buildSymbol({ ...emptyDraft(), ...draftFromSymbol(ls, 'abc') });
  expect(built.pathX).toBe(0);
  expect(symbolSchema.safeParse(built).success).toBe(true);
});

it('ein Symbol aus dem Kastenassistenten behält seine Pfadmitte', () => {
  const made = deviceBox({ id: 'eigen:x', name: 'Kasten', category: 'K', letter: 'K', top: ['L1', 'L2', 'L3'], bottom: ['U', 'V', 'W'], left: [], right: [] });
  expect(made.pathX).toBe(0);
  expect(buildSymbol({ ...emptyDraft(), ...draftFromBox(made) }).pathX).toBe(0);
});

it('ein neues Symbol und eines ohne Pfadmitte tragen keine', () => {
  const view: SymbolDef = { ...LIBRARY[0]! };
  delete view.pathX;
  const opened = { ...emptyDraft(), ...draftFromSymbol(LIBRARY[0]!, 'a') };
  expect(buildSymbol({ ...opened, ...draftFromSymbol(view, 'b') }).pathX).toBeUndefined();
  expect(buildSymbol({ ...opened, ...emptyDraft() }).pathX).toBeUndefined();
});
