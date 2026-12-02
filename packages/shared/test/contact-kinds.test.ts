import { describe, expect, it } from 'vitest';
import * as S from '../src';

/** Paket 3 der Symbolergänzung: weitere Kontaktarten (Entwurf 2026-12-02-kontaktarten-design.md). */
const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`);

const CASES: [id: string, category: string, letter: string, pins: string[], fn: S.SymbolFunction][] = [
  ['schliesser-voreilend', 'Kontakte', 'K', ['13', '14'], 'contact'],
  ['oeffner-nacheilend', 'Kontakte', 'K', ['21', '22'], 'contact'],
  ['wechsler-ansprech', 'Kontakte', 'K', ['16', '18', '15'], 'contact'],
  ['wechsler-rueckfall', 'Kontakte', 'K', ['16', '18', '15'], 'contact'],
  ['wischer', 'Kontakte', 'K', ['13', '14'], 'contact'],
  ['ueberlast-oe', 'Kontakte', 'F', ['95', '96'], 'contact'],
  ['ueberlast-s', 'Kontakte', 'F', ['97', '98'], 'contact'],
  ['druckwaechter', 'Sensoren', 'B', ['13', '14'], 'other'],
  ['temperaturwaechter', 'Sensoren', 'B', ['13', '14'], 'other'],
  ['stroemungswaechter', 'Sensoren', 'B', ['13', '14'], 'other'],
  ['schwimmerschalter-s', 'Sensoren', 'B', ['13', '14'], 'other'],
  ['schwimmerschalter-oe', 'Sensoren', 'B', ['21', '22'], 'other'],
  ['naeherungsschalter', 'Sensoren', 'B', ['13', '14'], 'other'],
  ['naeherungsschalter-magnet', 'Sensoren', 'B', ['13', '14'], 'other'],
];

const xs = (s: S.SymbolDef) => s.geometry.flatMap((g) => (g.t === 'line' ? g.pts.map((p) => p[0]) : g.t === 'circle' || g.t === 'arc' ? [g.c[0] - g.r] : []));

describe('Weitere Kontaktarten', () => {
  it.each(CASES)('%s: Gruppe, Kennbuchstabe, Anschlüsse, Funktion, Herkunft', (id, category, letter, pins, fn) => {
    const s = lib(id);
    expect(s, id).toBeDefined();
    expect([s!.category, s!.letter, s!.review, s!.version, s!.pathX]).toEqual([category, letter, 'unverified', 1, 0]);
    expect(s!.pins.map((p) => p.name)).toEqual(pins);
    expect(new Set(s!.pins.map((p) => Math.abs(p.y)))).toEqual(new Set([500]));
    expect(S.keyFunction(`basis:${id}@1`)).toBe(fn);
    expect(S.symbolSchema.safeParse(s).success).toBe(true);
  });

  it.each(CASES.map((c) => c[0]))('%s: Kennzeichen links der Zeichnung', (id) => {
    const s = lib(id)!;
    expect(s.tagAt!.at[0]).toBeLessThan(Math.min(...xs(s)) - 50);
  });

  it('Wächter tragen ihre Grösse mit «>» im Kästchen', () => {
    const texts = (id: string) => lib(id)!.geometry.flatMap((g) => (g.t === 'text' ? [g.text] : []));
    expect([texts('druckwaechter'), texts('temperaturwaechter'), texts('stroemungswaechter')]).toEqual([['p>'], ['ϑ>'], ['v>']]);
  });

  it('Schwimmer und Überlastrelais-Kontakt hängen ohne Wirklinie am Schaltstück (TBZ-Darstellung)', () => {
    for (const id of ['schwimmerschalter-s', 'schwimmerschalter-oe', 'ueberlast-oe', 'ueberlast-s'])
      expect(lib(id)!.geometry.filter((g) => g.t === 'line' && g.dash), id).toEqual([]);
  });

  it('der Thermokontakt mit Haken ist durch den Kontakt des Überlastrelais ersetzt', () => {
    expect(lib('thermokontakt-oe')).toBeUndefined();
    expect(lib('druckschalter-s')).toBeUndefined();
  });

  it('die verzögerten Wechsler liegen wie der Wechsler, mit Bogen', () => {
    for (const id of ['wechsler-ansprech', 'wechsler-rueckfall']) {
      expect(lib(id)!.pins.map((p) => [p.x, p.y])).toEqual(lib('wechsler')!.pins.map((p) => [p.x, p.y]));
      expect(lib(id)!.geometry.filter((g) => g.t === 'arc')).toHaveLength(1);
    }
  });
});

describe('Korrekturen nach den Schulunterlagen', () => {
  it('Taster werden durch Drücken betätigt (E statt ⊢)', () => {
    for (const id of ['taster-s', 'taster-oe']) {
      const e = lib(id)!.geometry.find((g) => g.t === 'line' && !g.dash && g.pts.length === 4 && g.pts[1]![0] === -500 && g.pts[2]![0] === -500);
      expect(e, id).toBeDefined();
    }
  });

  it('Remanenzrelais: Spule A1/A2 mit Zusatzfeld', () => {
    const s = lib('relais-remanenz')!;
    expect([s.category, s.letter, s.version, s.pins.map((p) => p.name)]).toEqual(['Schütze und Relais', 'K', 1, ['A1', 'A2']]);
    expect(S.keyFunction('basis:relais-remanenz@1')).toBe('coil');
  });
});
