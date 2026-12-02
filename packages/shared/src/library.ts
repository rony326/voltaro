import type { Pin, SymbolShape as Shape, SymbolDef } from './symbols';
import type { Dir, Pt } from './geometry';
import { POLE, SWITCH_PIN_Y } from './symbol-style';

/**
 * Grundbibliothek, selbst gezeichnet nach allgemein gebräuchlicher Darstellung. Nichts stammt aus der
 * IEC-60617-Datenbank. Darstellung und Kennbuchstaben sind fachlich ungeprüft.
 */
const mm = (v: number) => Math.round(v * 100);
const p = (x: number, y: number): Pt => [mm(x), mm(y)];
const L = (...c: number[]): Shape => ({ t: 'line', pts: Array.from({ length: c.length / 2 }, (_, i) => p(c[2 * i]!, c[2 * i + 1]!)) });
const D = (...c: number[]): Shape => ({ ...(L(...c) as Extract<Shape, { t: 'line' }>), dash: true });
const R = (x: number, y: number, w: number, h: number): Shape => ({ t: 'line', closed: true, pts: [p(x, y), p(x + w, y), p(x + w, y + h), p(x, y + h)] });
const C = (x: number, y: number, r: number, fill = false): Shape => ({ t: 'circle', c: p(x, y), r: mm(r), ...(fill ? { fill } : {}) });
const A = (x: number, y: number, r: number, from: number, to: number): Shape => ({ t: 'arc', c: p(x, y), r: mm(r), from, to });
const T = (x: number, y: number, text: string, size = 2.5, anchor: 'start' | 'middle' | 'end' = 'middle'): Shape => ({ t: 'text', at: p(x, y), text, size: mm(size), anchor });
const pin = (name: string, x: number, y: number, dir: Dir, required = false): Pin => ({ id: name, name, x: mm(x), y: mm(y), dir, required });
const top = (name: string, x = 0, y = -7.5, required = false) => pin(name, x, y, 'up', required);
const bottom = (name: string, x = 0, y = 7.5, required = false) => pin(name, x, y, 'down', required);

function sym(id: string, name: string, category: string, letter: string, pins: Pin[], geometry: Shape[], tagX = -3.5): SymbolDef {
  return {
    format: 1, id: `basis:${id}`, version: 1, name, category, letter, geometry, pins,
    tagAt: { at: p(tagX, -1), anchor: 'end' },
    source: 'Voltaro, eigene Zeichnung', license: 'proprietär', author: 'Voltaro', review: 'unverified',
  };
}

/** Polabstand mehrpoliger Geräte in mm, wie Klemmenblöcke und Schienensätze (`BLOCK_PITCH`, `RAIL_PITCH`). */
const P = POLE / 100;
/** Anschlusshöhe der Schaltglieder in mm (±5 mm). */
const H = SWITCH_PIN_Y / 100;
/** Neue Fassung eines Symbols, dessen Anschlüsse sich geändert haben (Polabstand 7,5 → 5 mm). */
const v2 = (s: SymbolDef): SymbolDef => ({ ...s, version: 2 });
/** Fassung im kompakten Look: nächste Version, Pfadmitte im Einfügepunkt. */
const bump = (s: SymbolDef): SymbolDef => ({ ...s, version: s.version + 1, pathX: 0 });
const up = (name: string, x = 0, required = false) => top(name, x, -H, required);
const down = (name: string, x = 0, required = false) => bottom(name, x, H, required);

/** Erster Pol auf seinem festen Platz: dreiphasig auf L1 (−5 mm), ein- und zweipolig auf der Mitte. */
const firstPole = (n: number) => (n >= 3 ? -P : 0);
/** Schliesser zwischen y=-5 und y=5 bei x: Festkontakt oben bis −2, Schaltstück von (x−2, −1,5) zum Anschluss unten. */
const makeContact = (x: number): Shape[] => [L(x, -H, x, -2), L(x - 2, -1.5, x, 2, x, H)];
const breakContact = (x: number): Shape[] => [L(x, -H, x, -2, x + 2, -2), L(x + 1.6, -2.8, x, 2, x, H)];
const poles = (n: number, fn: (x: number) => Shape[], from = firstPole(n)) => Array.from({ length: n }, (_, i) => fn(from + i * P)).flat();
const polePins = (names: [string, string][]) => {
  const from = firstPole(names.length);
  return names.flatMap(([a, b], i) => [up(a, from + i * P, true), down(b, from + i * P, true)]);
};
/** LS-Pol: Kreuz am Festkontakt, Auslöser-Kästchen links unten am Pol. */
const breaker = (x: number): Shape[] => [...makeContact(x), L(x - 0.6, -2.6, x + 0.6, -1.4), L(x + 0.6, -2.6, x - 0.6, -1.4), R(x - 2.1, 2.6, 1.2, 1.6)];
/** Wirkverbindung über n Pole, durch die Schaltstücke. */
const link = (n: number, y = 0.2) => (n > 1 ? [D(firstPole(n) - 1, y, firstPole(n) + (n - 1) * P - 1, y)] : []);
/** Neutralleitertrenner: Strich am Festkontakt, von Hand geschaltet, ohne Verbindung zu den Polen. */
const neutralLink = (x: number): Shape[] => [...makeContact(x), L(x - 0.8, -2, x + 0.8, -2), D(x - 1, 0.2, x + 2.5, 0.2), L(x + 2.5, -1, x + 2.5, 1.4)];
const NEUTRAL: [string, string] = ['N', 'N2'];
const three: [string, string][] = [['1', '2'], ['3', '4'], ['5', '6']];
/** Thermisches Element eines Pols, 4,5 mm hoch ab y. */
const thermal = (x: number, y: number): Shape => L(x, y, x, y + 1, x + 2, y + 1, x + 2, y + 3.5, x, y + 3.5, x, y + 4.5);
/** Summenstromwandler mit «IΔ» rechts des letzten Pols. */
const residual = (x: number, last: number, r: number): Shape[] => [C(x, 3.5, r), T(last + 2.5, 4.2, 'IΔ', 2.2, 'start')];
const coil = () => [L(0, -H, 0, -2.5), R(-4, -2.5, 8, 5), L(0, 2.5, 0, H)];
const coilPins = () => [up('A1', 0, true), down('A2', 0, true)];
/** Zusatzfelder links der Spule, 3 mm breit, mit linker Kante bei x. */
const field = (x: number): Shape => R(x, -2.5, 3, 5);
const crossed = (x: number): Shape[] => [field(x), L(x, -2.5, x + 3, 2.5), L(x, 2.5, x + 3, -2.5)];
const filled = (x: number): Shape => ({ ...(field(x) as Extract<Shape, { t: 'line' }>), fill: true });
const pulse = (x: number): Shape[] => [field(x), L(x + 0.4, 1.2, x + 1, 1.2, x + 1, -1.2, x + 2, -1.2, x + 2, 1.2, x + 2.6, 1.2)];
/**
 * Verzögerung eines Kontakts: doppelte Verbindungslinie vom Schaltstück (x je Linie) zum Halbbogen. Verzögert wird die
 * Bewegung zur offenen Seite des Bogens hin: ansprechverzögert nach rechts offen, rückfallverzögert nach links.
 * Liegt über dem Rückverweis am Kontakt.
 */
function delay(kind: 'on' | 'off', blade: (y: number) => number): Shape[] {
  const y = -0.2, half = 0.4, r = 1.4, left = -5.4;
  const cx = kind === 'on' ? left + r : left;
  const reach = Math.sqrt(r * r - half * half);
  const end = kind === 'on' ? cx - reach : cx + reach;
  return [
    ...[y - half, y + half].map((at) => L(end, at, blade(at), at)),
    kind === 'on' ? A(cx, y, r, 90, 270) : A(cx, y, r, -90, 90),
  ];
}
/** Pole eines Überspannungsableiters auf ihren Plätzen; PE unten bei x = pe, mittig unter den Polen. */
const arrester = (n: number, pe: number): Shape[] => [
  ...poles(n, (x) => [L(x, -H, x, -3), R(x - 1.25, -3, 2.5, 4), L(x - 1.75, 0.5, x + 1.75, -2.5), L(x, 1, x, 2.5)]),
  ...(n > 1 ? [L(firstPole(n), 2.5, firstPole(n) + (n - 1) * P, 2.5)] : []), L(pe, 2.5, pe, H),
];
const arresterPins = (names: string[], pe: number): Pin[] => [...names.map((n, i) => up(n, firstPole(names.length) + i * P, true)), down('PE', pe, true)];
/**
 * Meldekontakt (Wechsler) bis x, mit Wirkverbindung ab from. Seine Anschlüsse zeigen nach rechts, damit mehrpoliges
 * Verbinden (gleiche Richtung) keine Phase auf ihn legt.
 */
const signal = (from: number, x: number): Shape[] => [
  L(x, 0, x - 5, 0, x - 10, -2.5), L(x, -5, x - 9.5, -5, x - 9.5, -2.5), L(x, 5, x - 9.5, 5, x - 9.5, 2.5), D(from, -1.2, x - 7.5, -1.2),
];
const signalPins = (x: number): Pin[] => [pin('11', x, 0, 'right'), pin('12', x, -5, 'right'), pin('14', x, 5, 'right')];
/** Überspannungsableiter, wahlweise mit Meldekontakt rechts des letzten Pols. */
function surge(id: string, name: string, phases: string[], pe: number, melde: boolean): SymbolDef {
  const last = firstPole(phases.length) + (phases.length - 1) * P;
  return bump(v2(sym(id, name, 'Schutzorgane', 'F', [...arresterPins(phases, pe), ...(melde ? signalPins(last + 17.5) : [])],
    [...arrester(phases.length, pe), ...(melde ? signal(last + 3, last + 17.5) : [])], firstPole(phases.length) - 3.5)));
}
/** Netzwerk-Switch mit einem Anschluss je Port und Kleinspannung oben. */
function networkSwitch(ports: number): SymbolDef {
  const first = -2.5 * (ports - 1), half = 2.5 * ports, xs = Array.from({ length: ports }, (_, i) => first + i * 5);
  return sym(`switch-${ports}`, `Switch ${ports} Ports`, 'Netzwerk', 'K', [top('+', -2.5, -10), top('-', 2.5, -10), ...xs.map((x, i) => bottom(String(i + 1), x, 10))], [
    R(-half, -6, 2 * half, 12), T(0, -1, 'Switch', 3), L(-2.5, -10, -2.5, -6), L(2.5, -10, 2.5, -6), ...xs.flatMap((x) => [R(x - 1.5, 3, 3, 3), L(x, 6, x, 10)]),
  ], -half - 1);
}
/** Lage des beweglichen Schaltstücks auf der Höhe y. */
const makeBlade = (y: number) => -2 + ((y + 1.5) / 3.5) * 2;
const breakBlade = (y: number) => 1.6 - ((y + 2.8) / 4.8) * 1.6;
const delayedMake = (id: string, name: string, kind: 'on' | 'off') =>
  bump(sym(id, name, 'Kontakte', 'K', [up('17'), down('18')], [...makeContact(0), ...delay(kind, makeBlade)], -6.5));
const delayedBreak = (id: string, name: string, kind: 'on' | 'off') =>
  bump(sym(id, name, 'Kontakte', 'K', [up('25'), down('26')], [...breakContact(0), ...delay(kind, breakBlade)], -6.5));

/**
 * Kästchen eines Klemmenblocks: 5 mm breit (Polabstand `P`), 7,5 mm hoch, Anschluss 1 (intern) oben, 2 (extern) unten. Das Kennzeichen
 * und die Klemmennummer zeichnet die Szene; das Symbol hat darum keine Lage für das Kennzeichen. Nicht in der Auswahl.
 */
export const BLOCK_BOX: SymbolDef = sym('klemmenkasten', 'Klemmenkasten', 'Klemmen und Stecker', 'X', [top('1', 0, -5), bottom('2', 0, 5)],
  [R(-2.5, -3.75, 5, 7.5), L(0, -5, 0, -3.75), L(0, 3.75, 0, 5)]);
delete BLOCK_BOX.tagAt;

export const LIBRARY: SymbolDef[] = [
  bump(sym('ls-1p', 'Leitungsschutzschalter 1-polig', 'Schutzorgane', 'F', polePins([['1', '2']]), breaker(0))),
  bump(v2(sym('ls-3p', 'Leitungsschutzschalter 3-polig', 'Schutzorgane', 'F', polePins(three), [...poles(3, breaker), ...link(3)], -8.5))),
  bump(v2(sym('ls-1p-nt', 'Leitungsschutzschalter 1-polig mit Neutralleitertrenner', 'Schutzorgane', 'F', polePins([['1', '2'], NEUTRAL]), [...breaker(0), ...neutralLink(P)]))),
  bump(v2(sym('ls-3p-nt', 'Leitungsschutzschalter 3-polig mit Neutralleitertrenner', 'Schutzorgane', 'F', polePins([...three, NEUTRAL]), [...poles(3, breaker), ...link(3), ...neutralLink(2 * P)], -8.5))),
  bump(v2(sym('fi-4p', 'FI-Schutzschalter 4-polig', 'Schutzorgane', 'F', polePins([...three, NEUTRAL]), [...poles(4, makeContact), ...link(4), ...residual(P / 2, 2 * P, 1.2)], -8.5))),
  bump(v2(sym('fi-2p', 'FI-Schutzschalter 2-polig', 'Schutzorgane', 'F', polePins([['1', '2'], NEUTRAL]), [...poles(2, makeContact), ...link(2), ...residual(P / 2, P, 1.2)]))),
  bump(v2(sym('fils-2p', 'FI/LS-Schalter 2-polig', 'Schutzorgane', 'F', polePins([['1', '2'], NEUTRAL]), [...breaker(0), ...makeContact(P), ...link(2), ...residual(P / 2, P, 1)]))),
  bump(v2(sym('fils-4p', 'FI/LS-Schalter 4-polig', 'Schutzorgane', 'F', polePins([...three, NEUTRAL]), [...poles(3, breaker), ...makeContact(2 * P), ...link(4), ...residual(1.5 * P, 2 * P, 1)], -8.5))),
  bump(sym('sicherung', 'Sicherung', 'Schutzorgane', 'F', polePins([['1', '2']]), [L(0, -H, 0, H), R(-1, -2.5, 2, 5)])),
  bump(v2(sym('sicherung-3p', 'Sicherung 3-polig', 'Schutzorgane', 'F', polePins(three), poles(3, (x) => [L(x, -H, x, H), R(x - 1, -2.5, 2, 5)]), -8.5))),
  bump(v2(sym('ls-3x1p', 'Sicherungsgruppe 3 × LS 1-polig', 'Schutzorgane', 'F', polePins(three), poles(3, breaker), -8.5))),
  v2(sym('motorschutz-3p', 'Motorschutzschalter 3-polig', 'Schutzorgane', 'Q', three.flatMap(([a, b], i) => [top(a, i * P, -10, true), bottom(b, i * P, 12.5, true)]), [
    ...poles(3, (x) => [L(x, -10, x, -5), L(x - 2.5, -4.5, x, 0, x, 3), L(x - 0.8, -5.8, x + 0.8, -4.2), L(x + 0.8, -5.8, x - 0.8, -4.2), thermal(x, 3), L(x, 7.5, x, 12.5)], 0),
    D(-6, -2.2, 2 * P - 1.2, -2.2), L(-6, -4.2, -6, -0.2), R(-3, 3, 2 * P + 6, 5.5), T(2 * P + 4.5, 6.8, 'I>', 2.5, 'start'),
  ], -8)),
  bump(v2(sym('ueberlastrelais-3p', 'Überlastrelais 3-polig', 'Schutzorgane', 'F', polePins(three), [
    ...poles(3, (x) => [L(x, -H, x, -2.5), thermal(x, -2.5), L(x, 2, x, H)]), R(-P - 3, -3.5, 2 * P + 6, 6.5),
  ], -P - 4))),
  surge('ueberspannung-4p', 'Überspannungsableiter 3P+N', ['L1', 'L2', 'L3', 'N'], P / 2, false),
  surge('ueberspannung-4p-melde', 'Überspannungsableiter 3P+N mit Meldekontakt', ['L1', 'L2', 'L3', 'N'], P / 2, true),
  surge('ueberspannung-3p', 'Überspannungsableiter 3P', ['L1', 'L2', 'L3'], 0, false),
  surge('ueberspannung-3p-melde', 'Überspannungsableiter 3P mit Meldekontakt', ['L1', 'L2', 'L3'], 0, true),
  surge('ueberspannung-1p', 'Überspannungsableiter 1P', ['L'], 0, false),
  surge('ueberspannung-1p-melde', 'Überspannungsableiter 1P mit Meldekontakt', ['L'], 0, true),
  surge('ueberspannung-2p', 'Überspannungsableiter 1P+N', ['L', 'N'], P / 2, false),
  surge('ueberspannung-2p-melde', 'Überspannungsableiter 1P+N mit Meldekontakt', ['L', 'N'], P / 2, true),
  bump(sym('schuetz-spule', 'Schützspule', 'Schütze und Relais', 'Q', coilPins(), coil(), -5)),
  bump(sym('relais-spule', 'Relaisspule', 'Schütze und Relais', 'K', coilPins(), coil(), -5)),
  bump(sym('relais-ansprech', 'Relais ansprechverzögert', 'Schütze und Relais', 'K', coilPins(), [...coil(), ...crossed(-7)], -8)),
  bump(sym('relais-rueckfall', 'Relais rückfallverzögert', 'Schütze und Relais', 'K', coilPins(), [...coil(), filled(-7)], -8)),
  bump(sym('relais-ansprech-rueckfall', 'Relais ansprech- und rückfallverzögert', 'Schütze und Relais', 'K', coilPins(), [...coil(), filled(-10), ...crossed(-7)], -11)),
  bump(sym('schrittschalter', 'Schrittschalter (Stromstossrelais)', 'Schütze und Relais', 'K', coilPins(), [...coil(), ...pulse(-7)], -8)),
  bump(v2(sym('hauptkontakte-3p', 'Hauptkontakte 3-polig', 'Kontakte', 'Q', polePins(three), [...poles(3, makeContact), ...poles(3, (x) => [A(x, -2.6, 0.6, -90, 90)]), ...link(3)], -8.5))),
  bump(v2(sym('hauptschalter-3p', 'Hauptschalter 3-polig', 'Taster und Schalter', 'Q', polePins(three), [
    ...poles(3, (x) => [...makeContact(x), C(x, -2.4, 0.4)]), D(-P - 4, 0.2, P - 1, 0.2), L(-P - 4, -1.8, -P - 4, 2.2), L(-P - 5, -1.8, -P - 3, -1.8),
  ], -P - 6))),
  bump(sym('schliesser', 'Schliesser', 'Kontakte', 'K', [up('13'), down('14')], makeContact(0))),
  // Kanal eines Geräts (Loxone-Relaisausgang, Eingang, Analog- oder Dimmerkanal) im Strompfad der Last. Die Namen setzt
  // die Wahl «Kanal» (`channels.ts`); «?» heisst: noch kein Kanal gewählt.
  bump(sym('kanalkontakt', 'Kanalkontakt', 'Kontakte', 'K', [{ ...up('1'), name: '?' }, { ...down('2'), name: '?' }], makeContact(0))),
  bump(sym('oeffner', 'Öffner', 'Kontakte', 'K', [up('21'), down('22')], breakContact(0))),
  bump(sym('wechsler', 'Wechsler', 'Kontakte', 'K', [up('12', -2.5), up('14', 2.5), down('11', 0)], [L(-2.5, -H, -2.5, -2, 0, -2), L(2.5, -H, 2.5, -2), L(-0.8, -2.8, 0, 2, 0, H)], -5)),
  delayedMake('schliesser-ansprech', 'Schliesser ansprechverzögert', 'on'),
  delayedMake('schliesser-rueckfall', 'Schliesser rückfallverzögert', 'off'),
  delayedBreak('oeffner-ansprech', 'Öffner ansprechverzögert', 'on'),
  delayedBreak('oeffner-rueckfall', 'Öffner rückfallverzögert', 'off'),
  bump(sym('taster-s', 'Taster Schliesser', 'Taster und Schalter', 'S', [up('13'), down('14')], [...makeContact(0), D(-5, 0.2, -1.1, 0.2), L(-5, -1.5, -5, 1.9)], -6.5)),
  bump(sym('taster-oe', 'Taster Öffner', 'Taster und Schalter', 'S', [up('21'), down('22')], [...breakContact(0), D(-5, 0, 0.6, 0), L(-5, -1.8, -5, 1.8)], -6.5)),
  bump(sym('schalter', 'Schalter rastend', 'Taster und Schalter', 'S', [up('13'), down('14')], [...makeContact(0), D(-5, 0.2, -1.1, 0.2), L(-5, -1.5, -5, 1.9), L(-4, 0.2, -3.4, 1.2, -2.8, 0.2)], -6.5)),
  sym('klemme', 'Klemme', 'Klemmen und Stecker', 'X', [top('1', 0, -2.5), bottom('2', 0, 2.5)], [L(0, -2.5, 0, -1), C(0, 0, 1), L(0, 1, 0, 2.5)], -2),
  sym('steckverbinder', 'Steckverbinder', 'Klemmen und Stecker', 'X', [top('1', 0, -5), bottom('2', 0, 5)], [L(0, -5, 0, -1.5), A(0, 0, 1.5, 180, 360), L(0, 0, 0, 5), C(0, 0, 0.5, true)]),
  networkSwitch(5),
  networkSwitch(8),
  sym('netzteil', 'Netzteil AC/DC', 'Stromversorgung', 'T', [top('L', -2.5, -10, true), top('N', 2.5, -10, true), bottom('+', -2.5, 10, true), bottom('-', 2.5, 10, true)], [L(-2.5, -10, -2.5, -6), L(2.5, -10, 2.5, -6), R(-6, -6, 12, 12), L(-6, 6, 6, -6), T(-2.5, -2, '~', 3.5), T(2.5, 4, '=', 3.5), L(-2.5, 6, -2.5, 10), L(2.5, 6, 2.5, 10)], -8),
  v2(sym('trafo', 'Transformator', 'Stromversorgung', 'T', [top('1.1', 0, -10, true), bottom('2.1', 0, 10, true), top('1.2', P, -10), bottom('2.2', P, 10)], [L(0, -10, 0, -7, P / 2, -7, P / 2, -6), L(P, -10, P, -7, P / 2, -7), C(P / 2, -2.5, 3.5), C(P / 2, 2.5, 3.5), L(P / 2, 6, P / 2, 7, 0, 7, 0, 10), L(P / 2, 7, P, 7, P, 10)])),
  v2(sym('motor-3ph', 'Drehstrommotor', 'Motoren', 'M', [top('U1', -P, -10, true), top('V1', 0, -10, true), top('W1', P, -10, true), pin('PE', 15, 0, 'right')], [L(-P, -10, -P, -3.3), L(0, -10, 0, -6), L(P, -10, P, -3.3), D(6, 0, 15, 0), C(0, 0, 6), T(0, 0.5, 'M', 4), T(0, 4.5, '3~', 2.5)], -10)),
  sym('motor-1ph', 'Wechselstrommotor', 'Motoren', 'M', [top('U1', -2.5, -10, true), top('U2', 2.5, -10, true)], [L(-2.5, -10, -2.5, -5.4), L(2.5, -10, 2.5, -5.4), C(0, 0, 6), T(0, 0.5, 'M', 4), T(0, 4.5, '1~', 2.5)], -8),
  v2(sym('motor-3ph-6', 'Drehstrommotor 6 Anschlüsse', 'Motoren', 'M', [
    ...['U1', 'V1', 'W1'].map((n, i) => top(n, (i - 1) * P, -10, true)), ...['W2', 'U2', 'V2'].map((n, i) => bottom(n, (i - 1) * P, 10, true)), pin('PE', 15, 0, 'right'),
  ], [
    L(-P, -10, -P, -3.3), L(0, -10, 0, -6), L(P, -10, P, -3.3), L(-P, 10, -P, 3.3), L(0, 10, 0, 6), L(P, 10, P, 3.3),
    D(6, 0, 15, 0), C(0, 0, 6), T(0, 0.5, 'M', 4), T(0, 4.5, '3~', 2.5),
  ], -10)),
  v2(sym('frequenzumrichter', 'Frequenzumrichter', 'Stromversorgung', 'T', [
    ...['L1', 'L2', 'L3'].map((n, i) => top(n, (i - 1) * P, -12.5, true)), pin('PE', 2 * P, -12.5, 'up'),
    ...['U', 'V', 'W'].map((n, i) => bottom(n, (i - 1) * P, 12.5, true)), { ...pin('PE', 2 * P, 12.5, 'down'), id: 'PE2' },
  ], [
    ...[-P, 0, P, 2 * P].flatMap((x) => [L(x, -12.5, x, -8.5), L(x, 8.5, x, 12.5)]), R(-8.5, -8.5, 22, 17), L(-8.5, 8.5, 13.5, -8.5), T(-2.5, -2, '~ f1', 3.5), T(8, 6, '~ f2', 3.5),
  ], -10.5)),
  sym('meldeleuchte', 'Meldeleuchte', 'Meldegeräte', 'P', [top('X1', 0, -7.5, true), bottom('X2', 0, 7.5, true)], [L(0, -7.5, 0, -3), C(0, 0, 3), L(-2.1, -2.1, 2.1, 2.1), L(2.1, -2.1, -2.1, 2.1), L(0, 3, 0, 7.5)], -5),
  sym('sensor-3l', 'Sensor 3-Leiter', 'Sensoren', 'B', [top('BN', -5, -10, true), bottom('BU', -5, 10, true), bottom('BK', 5, 10, true)], [L(-5, -10, -5, -5), R(-7.5, -5, 15, 10), L(0, -3, 3, 0, 0, 3, -3, 0, 0, -3), L(-5, 5, -5, 10), L(5, 5, 5, 10)], -9),
  { ...sym('abbruch', 'Abbruchstelle', 'Verweise', '', [bottom('1', 0, 2.5, true)], [L(0, 2.5, 0, -1), L(-1.5, -1, 0, -3.5, 1.5, -1, -1.5, -1)]) },
  sym('pe', 'Schutzleiter PE', 'Potenziale und Erdung', '', [top('PE', 0, -5, true)], [L(0, -5, 0, -1), C(0, 1.5, 3), L(-2, -0.5, 2, -0.5), L(0, -1, 0, -0.5), L(-1.3, 1, 1.3, 1), L(-0.6, 2.5, 0.6, 2.5)]),
  sym('erde', 'Erdung', 'Potenziale und Erdung', '', [top('E', 0, -5, true)], [L(0, -5, 0, 0), L(-3, 0, 3, 0), L(-2, 1.2, 2, 1.2), L(-1, 2.4, 1, 2.4)]),
  sym('n', 'Neutralleiter N', 'Potenziale und Erdung', '', [top('N', 0, -5, true)], [L(0, -5, 0, 0), C(0, 1, 1), T(3, 2, 'N', 2.5, 'start')]),
];
