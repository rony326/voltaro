import { describe, expect, it } from 'vitest';
import * as S from '../src';

const all = () => S.POWER_LIBRARY;
const find = (id: string) => all().find((s) => s.id === id)!;
const pins = (id: string) => find(id).pins.map((p) => p.name);
const inCategory = (category: string) => all().filter((s) => s.category === category);
const RELAY = ['14', '13', 'I/O'];
const two = ['1+', '2+', '1-', '2-', ...RELAY], three = ['1+', '2+', '1-', '2-', '3-', ...RELAY];
const MAX = ['+', '+', '-', '-', '-', '11', '12', '14'];

describe('Netzteile und Zähler', () => {
  it('liefert die Geräte je Kategorie mit Kennbuchstabe', () => {
    const count: Record<string, number> = {};
    for (const s of all()) count[`${s.category} ${s.letter}`] = (count[`${s.category} ${s.letter}`] ?? 0) + 1;
    expect(count).toEqual({
      'Zähler Eastron B': 5, 'Zähler Shelly B': 1, 'Netzteile Pulse (EGSTON) T': 1,
      'Netzteile Weidmüller PRO MAX T': 11, 'Netzteile Weidmüller PRO MAX3 T': 4, 'Netzteile Weidmüller PRO TOP1 T': 20,
      'Netzteile Weidmüller PRO TOP2 T': 5, 'Netzteile Weidmüller PRO TOP3 T': 12,
    });
    expect(S.VENDOR_LIBRARIES.power).toBe(S.POWER_LIBRARY);
  });
  it('liefert gültige, ungeprüfte Symbole in Version 1 mit eindeutigen Kennungen, Namen und Anschlüssen', () => {
    const ids = [...S.LIBRARY, ...S.KNX_LIBRARY, ...S.LOXONE_LIBRARY, ...all()].map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(all().map((s) => s.name)).size).toBe(all().length);
    for (const s of all()) {
      expect(S.symbolSchema.safeParse(s).error, s.id).toBeUndefined();
      expect([s.review, s.version, S.symbolFunction(s)], s.id).toEqual(['unverified', 1, 'other']);
      expect(s.pins.length, s.id).toBeGreaterThan(0);
      expect(new Set(s.pins.map((p) => p.id)).size, s.id).toBe(s.pins.length);
      expect(new Set(s.pins.map((p) => `${p.x},${p.y}`)).size, s.id).toBe(s.pins.length);
      expect(s.pins.every((p) => p.x % S.GRID === 0 && p.y % S.GRID === 0), s.id).toBe(true);
    }
    expect(find('weidmueller:pro-top1-120w-24v-5a-ex').name).toBe('Weidmüller PRO TOP1 120W 24V 5A EX');
    expect(find('weidmueller:pro-max-180w-24v-7-5a').name).toBe('Weidmüller PRO MAX 180W 24V 7.5A');
    expect(find('weidmueller:pro-top3-960w-36v-26-6a-co').name).toBe('Weidmüller PRO TOP3 960W 36V 26,6A CO');
  });
  it('gibt die Anschlüsse der Weidmüller-Netzteile wieder', () => {
    for (const s of inCategory('Netzteile Weidmüller PRO MAX')) expect(pins(s.id), s.id).toEqual(['L', 'N', 'PE', ...MAX]);
    for (const s of inCategory('Netzteile Weidmüller PRO MAX3')) expect(pins(s.id), s.id).toEqual(['L1', 'L2', 'L3', 'PE', ...MAX]);
    for (const s of inCategory('Netzteile Weidmüller PRO TOP2')) expect(pins(s.id), s.id).toEqual(['L1', 'L2', 'PE', ...two]);
    // Drei Minusklemmen; alle übrigen TOP-Typen haben zwei.
    const top1 = ['120w-12v-10a', '72w-24v-3a', '120w-24v-5a', '120w-24v-5a-ex', '240w-24v-10a', '480w-24v-20a', '960w-24v-40a', '480w-48v-10a', '960w-48v-20a'].map((t) => `weidmueller:pro-top1-${t}`);
    const top3 = ['120w-24v-5a', '120w-24v-5a-co', '240w-24v-10a-co', '960w-24v-40a', '960w-24v-40a-co', '960w-36v-26-6a-co', '480w-48v-10a-co', '960w-48v-20a-co'].map((t) => `weidmueller:pro-top3-${t}`);
    for (const { series, input, withThree } of [{ series: 'TOP1', input: ['L', 'N', 'PE'], withThree: top1 }, { series: 'TOP3', input: ['L1', 'L2', 'L3', 'PE'], withThree: top3 }]) {
      const ids = inCategory(`Netzteile Weidmüller PRO ${series}`).map((s) => s.id);
      expect(ids).toEqual(expect.arrayContaining(withThree));
      for (const id of ids) expect(pins(id), id).toEqual([...input, ...(withThree.includes(id) ? three : two)]);
    }
  });
  it('gibt die Anschlüsse der Zähler und des Unterputznetzteils wieder', () => {
    const main = ['1', '2', '3', '4'], out = ['5', '6', '7', '8'], pulse = ['P1 -', 'P1 +', 'P2 -', 'P2 +'];
    for (const t of ['modbus', 'std', 'mt']) expect(pins(`eastron:sdm630-${t}`), t).toEqual([...main, 'B', 'A', 'G', ...pulse, ...out]);
    expect(pins('eastron:sdm630-mbus')).toEqual([...main, 'bus1', 'bus2', ...pulse, ...out]);
    expect(pins('eastron:sdm630-pulse')).toEqual([...main, ...pulse, ...out]);
    expect(pins('shelly:pro-3em')).toEqual(['C', 'N', 'A', 'B', 'IA', 'IB', 'IC', 'IN', 'LAN']);
    expect(pins('pulse:n1hfsw5-6-24v')).toEqual(['L', 'N', '-', '+']);
  });
  it('nennt je Symbol Dokument, Ausgabe und Prüfstand', () => {
    for (const s of all()) expect(s.source, s.id).toMatch(/^Datenblatt .+: .*(nicht gegengeprüft|ungeprüft)$/);
    const weidmueller = all().filter((s) => s.id.startsWith('weidmueller:'));
    const refs = weidmueller.flatMap((s) => /^Datenblatt Weidmüller Anleitung (\d{10})\/\d\d\/\d\d-\d{4} \(Artikel (\d{10})\): /.exec(s.source)!.slice(1));
    expect(new Set(refs).size).toBe(104);
    expect(find('weidmueller:pro-max3-120w-24v-5a').source).toContain('Anleitung 1522980000/06/01-2020 (Artikel 1478170000)');
    expect(find('eastron:sdm630-mbus').source).toContain('schlecht lesbar');
  });
});
