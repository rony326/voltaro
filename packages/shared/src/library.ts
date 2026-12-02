import type { Pin, SymbolShape as Shape, SymbolDef } from './symbols';
import type { Dir, Pt } from './geometry';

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
const P = 5;
/** Neue Fassung eines Symbols, dessen Anschlüsse sich geändert haben (Polabstand 7,5 → 5 mm). */
const v2 = (s: SymbolDef): SymbolDef => ({ ...s, version: 2 });

/** Kontakt zwischen y=-7.5 und y=7.5 bei x. */
const makeContact = (x: number): Shape[] => [L(x, -7.5, x, -2.5), L(x - 2.5, -2, x, 2.5, x, 7.5)];
const breakContact = (x: number): Shape[] => [L(x, -7.5, x, -2.5, x + 2.5, -2.5), L(x + 2, -3.5, x, 2.5, x, 7.5)];
const poles = (n: number, fn: (x: number) => Shape[]) => Array.from({ length: n }, (_, i) => fn(i * P)).flat();
const polePins = (names: [string, string][]) => names.flatMap(([a, b], i) => [top(a, i * P, -7.5, true), bottom(b, i * P, 7.5, true)]);
const breaker = (x: number): Shape[] => [...makeContact(x), L(x - 0.8, -3.3, x + 0.8, -1.7), L(x + 0.8, -3.3, x - 0.8, -1.7), R(x - 2.2, 3.2, 1.4, 2)];
const link = (n: number, y = 0.3) => (n > 1 ? [D(-1.2, y, (n - 1) * P - 1.2, y)] : []);
/** Neutralleitertrenner: von Hand geschaltet, ohne Verbindung zu den Polen. */
const neutralLink = (x: number): Shape[] => [...makeContact(x), L(x - 1, -2.5, x + 1, -2.5), D(x - 1.2, 0.3, x + 3, 0.3), L(x + 3, -1, x + 3, 1.6)];
const NEUTRAL: [string, string] = ['N', 'N2'];
const three: [string, string][] = [['1', '2'], ['3', '4'], ['5', '6']];
/** Thermisches Element eines Pols. */
const thermal = (x: number, y: number): Shape => L(x, y, x, y + 1, x + 2, y + 1, x + 2, y + 3.5, x, y + 3.5, x, y + 4.5);
const coil = () => [L(0, -7.5, 0, -2.5), R(-4, -2.5, 8, 5), L(0, 2.5, 0, 7.5)];
const coilPins = () => [top('A1', 0, -7.5, true), bottom('A2', 0, 7.5, true)];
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
  const y = -0.6, half = 0.4, r = 1.4, left = -5.6;
  const cx = kind === 'on' ? left + r : left;
  const reach = Math.sqrt(r * r - half * half);
  const end = kind === 'on' ? cx - reach : cx + reach;
  return [
    ...[y - half, y + half].map((at) => L(end, at, blade(at), at)),
    kind === 'on' ? A(cx, y, r, 90, 270) : A(cx, y, r, -90, 90),
  ];
}
/** Pole eines Überspannungsableiters ab x = 0; PE unten bei x = pe. */
const arrester = (n: number, pe: number): Shape[] => [
  ...poles(n, (x) => [L(x, -7.5, x, -4), R(x - 1.5, -4, 3, 6), L(x - 2, 1.2, x + 2, -3.2), L(x, 2, x, 5)]), ...(n > 1 ? [L(0, 5, (n - 1) * P, 5)] : []), L(pe, 5, pe, 10),
];
const arresterPins = (names: string[], pe: number): Pin[] => [...names.map((n, i) => top(n, i * P, -7.5, true)), bottom('PE', pe, 10, true)];
/**
 * Meldekontakt (Wechsler) bis x, mit Wirkverbindung ab from. Seine Anschlüsse zeigen nach rechts, damit mehrpoliges
 * Verbinden (gleiche Richtung) keine Phase auf ihn legt.
 */
const signal = (from: number, x: number): Shape[] => [
  L(x, 0, x - 5, 0, x - 10, -2.5), L(x, -5, x - 9.5, -5, x - 9.5, -2.5), L(x, 5, x - 9.5, 5, x - 9.5, 2.5), D(from, -1.2, x - 7.5, -1.2),
];
const signalPins = (x: number): Pin[] => [pin('11', x, 0, 'right'), pin('12', x, -5, 'right'), pin('14', x, 5, 'right')];
/** Netzwerk-Switch mit einem Anschluss je Port und Kleinspannung oben. */
function networkSwitch(ports: number): SymbolDef {
  const first = -2.5 * (ports - 1), half = 2.5 * ports, xs = Array.from({ length: ports }, (_, i) => first + i * 5);
  return sym(`switch-${ports}`, `Switch ${ports} Ports`, 'Netzwerk', 'K', [top('+', -2.5, -10), top('-', 2.5, -10), ...xs.map((x, i) => bottom(String(i + 1), x, 10))], [
    R(-half, -6, 2 * half, 12), T(0, -1, 'Switch', 3), L(-2.5, -10, -2.5, -6), L(2.5, -10, 2.5, -6), ...xs.flatMap((x) => [R(x - 1.5, 3, 3, 3), L(x, 6, x, 10)]),
  ], -half - 1);
}
/** Lage des beweglichen Schaltstücks auf der Höhe y. */
const makeBlade = (y: number) => -2.5 + ((y + 2) / 4.5) * 2.5;
const breakBlade = (y: number) => 2 - ((y + 3.5) / 6) * 2;
const delayedMake = (id: string, name: string, kind: 'on' | 'off') =>
  sym(id, name, 'Kontakte', 'K', [top('17'), bottom('18')], [...makeContact(0), ...delay(kind, makeBlade)], -6.5);
const delayedBreak = (id: string, name: string, kind: 'on' | 'off') =>
  sym(id, name, 'Kontakte', 'K', [top('25'), bottom('26')], [...breakContact(0), ...delay(kind, breakBlade)], -6.5);

/**
 * Kästchen eines Klemmenblocks: 5 mm breit (Polabstand `P`), 7,5 mm hoch, Anschluss 1 (intern) oben, 2 (extern) unten. Das Kennzeichen
 * und die Klemmennummer zeichnet die Szene; das Symbol hat darum keine Lage für das Kennzeichen. Nicht in der Auswahl.
 */
export const BLOCK_BOX: SymbolDef = sym('klemmenkasten', 'Klemmenkasten', 'Klemmen und Stecker', 'X', [top('1', 0, -5), bottom('2', 0, 5)],
  [R(-2.5, -3.75, 5, 7.5), L(0, -5, 0, -3.75), L(0, 3.75, 0, 5)]);
delete BLOCK_BOX.tagAt;

export const LIBRARY: SymbolDef[] = [
  sym('ls-1p', 'Leitungsschutzschalter 1-polig', 'Schutzorgane', 'F', polePins([['1', '2']]), breaker(0)),
  v2(sym('ls-3p', 'Leitungsschutzschalter 3-polig', 'Schutzorgane', 'F', polePins([['1', '2'], ['3', '4'], ['5', '6']]), [...poles(3, breaker), ...link(3)])),
  v2(sym('ls-1p-nt', 'Leitungsschutzschalter 1-polig mit Neutralleitertrenner', 'Schutzorgane', 'F', polePins([['1', '2'], NEUTRAL]), [...breaker(0), ...neutralLink(P)])),
  v2(sym('ls-3p-nt', 'Leitungsschutzschalter 3-polig mit Neutralleitertrenner', 'Schutzorgane', 'F', polePins([...three, NEUTRAL]), [...poles(3, breaker), ...link(3), ...neutralLink(3 * P)])),
  v2(sym('fi-4p', 'FI-Schutzschalter 4-polig', 'Schutzorgane', 'F', polePins([['1', '2'], ['3', '4'], ['5', '6'], ['N', 'N2']]), [...poles(4, makeContact), ...link(4), C(1.5 * P, 4.5, 1.5), T(3 * P + 2.5, 5, 'IΔ', 2.5, 'start')])),
  v2(sym('fi-2p', 'FI-Schutzschalter 2-polig', 'Schutzorgane', 'F', polePins([['1', '2'], NEUTRAL]), [...poles(2, makeContact), ...link(2), C(P / 2, 4.5, 1.5), T(P + 2.5, 5, 'IΔ', 2.5, 'start')])),
  v2(sym('fils-2p', 'FI/LS-Schalter 2-polig', 'Schutzorgane', 'F', polePins([['1', '2'], ['N', 'N2']]), [...breaker(0), ...makeContact(P), ...link(2), C(P / 2, 5, 1.2), T(P + 2.5, 5, 'IΔ', 2.2, 'start')])),
  v2(sym('fils-4p', 'FI/LS-Schalter 4-polig', 'Schutzorgane', 'F', polePins([...three, NEUTRAL]), [...poles(3, breaker), ...makeContact(3 * P), ...link(4), C(2.5 * P, 5, 1.2), T(3 * P + 2.5, 5, 'IΔ', 2.2, 'start')])),
  sym('sicherung', 'Sicherung', 'Schutzorgane', 'F', polePins([['1', '2']]), [L(0, -7.5, 0, 7.5), R(-1.5, -4, 3, 8)]),
  v2(sym('sicherung-3p', 'Sicherung 3-polig', 'Schutzorgane', 'F', polePins(three), poles(3, (x) => [L(x, -7.5, x, 7.5), R(x - 1.5, -4, 3, 8)]))),
  v2(sym('ls-3x1p', 'Sicherungsgruppe 3 × LS 1-polig', 'Schutzorgane', 'F', polePins(three), poles(3, breaker))),
  v2(sym('motorschutz-3p', 'Motorschutzschalter 3-polig', 'Schutzorgane', 'Q', three.flatMap(([a, b], i) => [top(a, i * P, -10, true), bottom(b, i * P, 12.5, true)]), [
    ...poles(3, (x) => [L(x, -10, x, -5), L(x - 2.5, -4.5, x, 0, x, 3), L(x - 0.8, -5.8, x + 0.8, -4.2), L(x + 0.8, -5.8, x - 0.8, -4.2), thermal(x, 3), L(x, 7.5, x, 12.5)]),
    D(-6, -2.2, 2 * P - 1.2, -2.2), L(-6, -4.2, -6, -0.2), R(-3, 3, 2 * P + 6, 5.5), T(2 * P + 4.5, 6.8, 'I>', 2.5, 'start'),
  ], -8)),
  v2(sym('ueberlastrelais-3p', 'Überlastrelais 3-polig', 'Schutzorgane', 'F', polePins(three), [...poles(3, (x) => [L(x, -7.5, x, -2.5), thermal(x, -2.5), L(x, 2, x, 7.5)]), R(-3, -3.5, 2 * P + 6, 6.5)], -5)),
  v2(sym('ueberspannung-4p', 'Überspannungsableiter 3P+N', 'Schutzorgane', 'F', arresterPins(['L1', 'L2', 'L3', 'N'], 1.5 * P), arrester(4, 1.5 * P), -5)),
  v2(sym('ueberspannung-4p-melde', 'Überspannungsableiter 3P+N mit Meldekontakt', 'Schutzorgane', 'F', [...arresterPins(['L1', 'L2', 'L3', 'N'], 1.5 * P), ...signalPins(3 * P + 17.5)], [...arrester(4, 1.5 * P), ...signal(3 * P + 3, 3 * P + 17.5)], -5)),
  v2(sym('ueberspannung-3p', 'Überspannungsableiter 3P', 'Schutzorgane', 'F', arresterPins(['L1', 'L2', 'L3'], P), arrester(3, P), -5)),
  v2(sym('ueberspannung-3p-melde', 'Überspannungsableiter 3P mit Meldekontakt', 'Schutzorgane', 'F', [...arresterPins(['L1', 'L2', 'L3'], P), ...signalPins(2 * P + 17.5)], [...arrester(3, P), ...signal(2 * P + 3, 2 * P + 17.5)], -5)),
  v2(sym('ueberspannung-1p', 'Überspannungsableiter 1P', 'Schutzorgane', 'F', arresterPins(['L'], 0), arrester(1, 0), -5)),
  v2(sym('ueberspannung-1p-melde', 'Überspannungsableiter 1P mit Meldekontakt', 'Schutzorgane', 'F', [...arresterPins(['L'], 0), ...signalPins(17.5)], [...arrester(1, 0), ...signal(3, 17.5)], -5)),
  v2(sym('ueberspannung-2p', 'Überspannungsableiter 1P+N', 'Schutzorgane', 'F', arresterPins(['L', 'N'], P / 2), arrester(2, P / 2), -5)),
  v2(sym('ueberspannung-2p-melde', 'Überspannungsableiter 1P+N mit Meldekontakt', 'Schutzorgane', 'F', [...arresterPins(['L', 'N'], P / 2), ...signalPins(P + 17.5)], [...arrester(2, P / 2), ...signal(P + 3, P + 17.5)], -5)),
  sym('schuetz-spule', 'Schützspule', 'Schütze und Relais', 'Q', [top('A1', 0, -7.5, true), bottom('A2', 0, 7.5, true)], coil(), -5),
  sym('relais-spule', 'Relaisspule', 'Schütze und Relais', 'K', [top('A1', 0, -7.5, true), bottom('A2', 0, 7.5, true)], coil(), -5),
  sym('relais-ansprech', 'Relais ansprechverzögert', 'Schütze und Relais', 'K', coilPins(), [...coil(), ...crossed(-7)], -8),
  sym('relais-rueckfall', 'Relais rückfallverzögert', 'Schütze und Relais', 'K', coilPins(), [...coil(), filled(-7)], -8),
  sym('relais-ansprech-rueckfall', 'Relais ansprech- und rückfallverzögert', 'Schütze und Relais', 'K', coilPins(), [...coil(), filled(-10), ...crossed(-7)], -11),
  sym('schrittschalter', 'Schrittschalter (Stromstossrelais)', 'Schütze und Relais', 'K', coilPins(), [...coil(), ...pulse(-7)], -8),
  v2(sym('hauptkontakte-3p', 'Hauptkontakte 3-polig', 'Kontakte', 'Q', polePins([['1', '2'], ['3', '4'], ['5', '6']]), [...poles(3, makeContact), ...poles(3, (x) => [A(x, -3.3, 0.8, -90, 90)]), ...link(3)])),
  v2(sym('hauptschalter-3p', 'Hauptschalter 3-polig', 'Taster und Schalter', 'Q', polePins(three), [...poles(3, (x) => [...makeContact(x), C(x, -2.9, 0.4)]), D(-6, 0.3, 2 * P - 1.2, 0.3), L(-6, -2.2, -6, 2.8), L(-7.2, -2.2, -4.8, -2.2)], -9)),
  sym('schliesser', 'Schliesser', 'Kontakte', 'K', [top('13'), bottom('14')], makeContact(0)),
  // Kanal eines Geräts (Loxone-Relaisausgang, Eingang, Analog- oder Dimmerkanal) im Strompfad der Last. Die Namen setzt
  // die Wahl «Kanal» (`channels.ts`); «?» heisst: noch kein Kanal gewählt.
  sym('kanalkontakt', 'Kanalkontakt', 'Kontakte', 'K', [{ ...top('1'), name: '?' }, { ...bottom('2'), name: '?' }], makeContact(0)),
  sym('oeffner', 'Öffner', 'Kontakte', 'K', [top('21'), bottom('22')], breakContact(0)),
  sym('wechsler', 'Wechsler', 'Kontakte', 'K', [top('12', -2.5), top('14', 2.5), bottom('11', 0)], [L(-2.5, -7.5, -2.5, -2.5, 0, -2.5), L(2.5, -7.5, 2.5, -2.5), L(-1, -3.5, 0, 2.5, 0, 7.5)], -5),
  delayedMake('schliesser-ansprech', 'Schliesser ansprechverzögert', 'on'),
  delayedMake('schliesser-rueckfall', 'Schliesser rückfallverzögert', 'off'),
  delayedBreak('oeffner-ansprech', 'Öffner ansprechverzögert', 'on'),
  delayedBreak('oeffner-rueckfall', 'Öffner rückfallverzögert', 'off'),
  sym('taster-s', 'Taster Schliesser', 'Taster und Schalter', 'S', [top('13'), bottom('14')], [...makeContact(0), D(-6, 0.3, -1.2, 0.3), L(-6, -1.5, -6, 2.1)], -8),
  sym('taster-oe', 'Taster Öffner', 'Taster und Schalter', 'S', [top('21'), bottom('22')], [...breakContact(0), D(-6, 0, 0.5, 0), L(-6, -1.8, -6, 1.8)], -8),
  sym('schalter', 'Schalter rastend', 'Taster und Schalter', 'S', [top('13'), bottom('14')], [...makeContact(0), D(-6, 0.3, -1.2, 0.3), L(-6, -1.5, -6, 2.1), L(-4.5, 0.3, -3.75, 1.5, -3, 0.3)], -8),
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
