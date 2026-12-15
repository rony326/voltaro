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
/**
 * Schutzorgane nach der Schema-Darstellung, die der Auftraggeber vorgegeben hat (Vorlagen vom 02.12.2026): Schliesser ohne
 * Kreuz, links am Schaltstück das Schaltschloss (LS-Teil), darunter der Auslösepfeil; beim FI sitzt an der Pfeilspitze
 * der Fehlerstromauslöser (Querstrich mit Schwanz). Überlast- und Kurzschlussauslöser werden nicht gezeichnet.
 */
/** x des Schaltstücks von `makeContact(x)` auf Höhe y. */
const bladeX = (x: number, y: number) => x - 2 + (2 * (y + 1.5)) / 3.5;
/** Richtung des Auslösepfeils (Einheitsvektor nach links unten) und seine Spitze. */
const TRIP = (() => { const dx = -2.3, dy = 1.2, n = Math.hypot(dx, dy); return { ux: dx / n, uy: dy / n, y: 0.8, len: n }; })();
const tripTip = (x: number): [number, number] => [bladeX(x, TRIP.y) + TRIP.ux * TRIP.len, TRIP.y + TRIP.uy * TRIP.len];
/** Schaltschloss: Linie parallel zum Auslösepfeil mit einem Höcker zur Oberseite, ab dem oberen Teil des Schaltstücks. */
const latch = (x: number): Shape => {
  const ux = TRIP.ux, uy = TRIP.uy, nx = -TRIP.uy, ny = TRIP.ux;
  // Schritte entlang des Pfeils (u) und quer dazu nach oben (n), in mm: flach, hoch, flach, runter, flach.
  const moves: [number, number][] = [[0.6, 0], [0, 0.6], [0.7, 0], [0, -0.6], [0.7, 0]];
  const pts = [bladeX(x, -0.5), -0.5];
  for (const [along, up] of moves) pts.push(pts.at(-2)! + ux * along + nx * up, pts.at(-1)! + uy * along + ny * up);
  return L(...pts);
};
/** Auslösepfeil vom unteren Teil des Schaltstücks schräg nach links unten, mit gefüllter Spitze. */
const tripArrow = (x: number): Shape[] => {
  const [tx, ty] = tripTip(x), head = 0.8, half = 0.3;
  const bx = tx - TRIP.ux * head, by = ty - TRIP.uy * head, nx = -TRIP.uy, ny = TRIP.ux;
  const tip: Shape = { t: 'line', closed: true, fill: true, pts: [p(tx, ty), p(bx + nx * half, by + ny * half), p(bx - nx * half, by - ny * half)] };
  return [L(bladeX(x, TRIP.y), TRIP.y, bx, by), tip];
};
/** Fehlerstromauslöser: Querstrich 0,5 mm vor der Pfeilspitze, senkrecht zum Pfeil, mit kurzem Schwanz in Pfeilrichtung. */
const rcd = (x: number): Shape[] => {
  const [tx, ty] = tripTip(x), cx = tx + TRIP.ux * 0.5, cy = ty + TRIP.uy * 0.5, nx = -TRIP.uy, ny = TRIP.ux, half = 0.6;
  return [L(cx + nx * half, cy + ny * half, cx - nx * half, cy - ny * half), L(cx, cy, cx + TRIP.ux, cy + TRIP.uy)];
};
/** Erster Pol eines Schutzorgans: Schliesser, Auslösepfeil, wahlweise Schaltschloss (LS) und Fehlerstromauslöser (FI). */
const protector = (x: number, parts: { latch?: boolean; rcd?: boolean }): Shape[] =>
  [...makeContact(x), ...(parts.latch ? [latch(x)] : []), ...tripArrow(x), ...(parts.rcd ? rcd(x) : [])];
/** Weitere Pole eines Schutzorgans ab dem zweiten Pol: Schliesser. */
const followers = (n: number) => poles(n - 1, makeContact, firstPole(n) + P);
/** Kennzeichen links von Schaltschloss und Pfeil. */
const protectorTag = (n: number) => firstPole(n) - 5;
/** Neues Symbol nach dem kompakten Look: Version 1, Pfadmitte im Einfügepunkt. */
const fresh = (s: SymbolDef): SymbolDef => ({ ...s, pathX: 0 });
/** x des Schaltstücks von `breakContact(x)` auf Höhe y. */
const breakBladeX = (x: number, y: number) => x + 1.6 - (1.6 * (y + 2.8)) / 4.8;
/** Gerade Schaltstücke: Schliesser oder Öffner, mit Höhe der Wirklinie und x des Schaltstücks auf beliebiger Höhe. */
const BLADES = {
  make: { draw: makeContact, y: 0.2, at: bladeX },
  break: { draw: breakContact, y: 0, at: breakBladeX },
  // Wechsler wie `basis:wechsler`; erst beim Zeichnen aufgelöst, weil die Hilfsfunktionen weiter unten stehen.
  change: { draw: () => changeover(), y: 0, at: (_x: number, y: number) => changeBlade(y) },
} as const;
/**
 * Betätigung links, mit gestrichelter Wirklinie ab x = from (Standard −4,6 mm) zum Schaltstück; `rest` zeichnet eine
 * Rastung (Schalter), ohne sie ist es ein Taster.
 */
function actuated(kind: keyof typeof BLADES, drive: (y: number) => Shape[], rest = false, from = -4.6): Shape[] {
  const b = BLADES[kind], y = b.y;
  return [...b.draw(0), D(from, y, b.at(0, y), y), ...drive(y), ...(rest ? [L(-3.8, y, -3.2, y + 1, -2.6, y)] : [])];
}
/** Pilzkopf (Not-Halt): Halbkreis links an einem senkrechten Strich. */
const mushroom = (y: number): Shape[] => [L(-4.6, y - 1.8, -4.6, y + 1.8), A(-4.6, y, 1.8, 90, 270)];
/**
 * Schloss (nach Vorlage des Auftraggebers): Schlüsselloch aus Ring und Trapez. Beim Schlüsselschalter führt eine Welle zur
 * Wirklinie, beim Schlüsseltaster beginnt die Wirklinie direkt am Schloss.
 */
const lockDrive = (wave: boolean) => (y: number): Shape[] => [
  C(-6.9, y - 1.2, 0.7), { t: 'line', closed: true, pts: [p(-7.3, y - 0.5), p(-6.5, y - 0.5), p(-6.1, y + 1.6), p(-7.7, y + 1.6)] },
  ...(wave ? [L(-6.3, y + 0.5, -5.9, y + 0.1, -5.5, y + 0.5, -5.1, y + 0.9, -4.6, y)] : []),
];
/** Drehen: senkrechter Strich mit Haken in Gegenrichtung oben und unten. */
const turnDrive = (y: number): Shape[] => [L(-4, y - 1.7, -4.6, y - 1.7, -4.6, y + 1.7, -5.2, y + 1.7)];
/** Nocke eines Positionsschalters: Dreieck links am Schaltstück. */
const cam = (kind: keyof typeof BLADES): Shape => {
  const at = BLADES[kind].at, y0 = -0.4, y1 = 0.8;
  return { t: 'line', closed: true, pts: [p(at(0, y0), y0), p(at(0, y1), y1), p(at(0, (y0 + y1) / 2) - 1.3, (y0 + y1) / 2)] };
};
/** Sicherung eines Pols. */
const fuse = (x: number): Shape[] => [L(x, -H, x, H), R(x - 1, -2.5, 2, 5)];
/** Neu gezeichnet nach Vorlage des Auftraggebers (02.12.2026), Anschlüsse unverändert: eine Version mehr. */
const redraw = (s: SymbolDef): SymbolDef => ({ ...s, version: s.version + 1 });
/** Wirkverbindung über n Pole, durch die Schaltstücke. */
const link = (n: number, y = 0.2) => (n > 1 ? [D(firstPole(n) - 1, y, firstPole(n) + (n - 1) * P - 1, y)] : []);
const NEUTRAL: [string, string] = ['N', 'N2'];
const three: [string, string][] = [['1', '2'], ['3', '4'], ['5', '6']];
/** Thermisches Element eines Pols, 4,5 mm hoch ab y. */
const thermal = (x: number, y: number): Shape => L(x, y, x, y + 1, x + 2, y + 1, x + 2, y + 3.5, x, y + 3.5, x, y + 4.5);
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
/**
 * Netzwerk-Switch mit einem Anschluss je Port und Kleinspannung oben. «+» liegt in der Pfadmitte, «−» 5 mm rechts davon,
 * wie die Ausgänge des Netzteils; die Ports stehen mittig unter dem Kasten.
 */
function networkSwitch(ports: number): SymbolDef {
  const first = -2.5 * (ports - 1), half = 2.5 * ports, xs = Array.from({ length: ports }, (_, i) => first + i * P);
  return bump(sym(`switch-${ports}`, `Switch ${ports} Ports`, 'Netzwerk', 'K', [top('+', 0), top('-', P), ...xs.map((x, i) => bottom(String(i + 1), x))], [
    R(-half, -5, 2 * half, 10), T(0, -1, 'Switch', 2.5), L(0, -7.5, 0, -5), L(P, -7.5, P, -5), ...xs.flatMap((x) => [R(x - 1.25, 2.5, 2.5, 2.5), L(x, 5, x, 7.5)]),
  ], -half - 1));
}
/**
 * Motor: Kreis mit Radius 5,5 mm um den Nullpunkt, Anschlüsse oben bei −7,5 mm auf den Plätzen L1 bis L3, PE rechts. Die
 * äusseren Zuleitungen enden am Kreis.
 */
const MOTOR_R = 5.5;
const motorLead = (x: number, y: number) => L(x, y, x, Math.sign(y) * Math.sqrt(MOTOR_R * MOTOR_R - x * x));
const motorBody = (kind: string): Shape[] => [C(0, 0, MOTOR_R), T(0, -0.5, 'M', 3.5), T(0, 3, kind, 2.2)];
const motorPe = (): Shape => D(MOTOR_R, 0, 10, 0);
/** Lage des beweglichen Schaltstücks auf der Höhe y. */
const makeBlade = (y: number) => -2 + ((y + 1.5) / 3.5) * 2;
const breakBlade = (y: number) => 1.6 - ((y + 2.8) / 4.8) * 1.6;
const delayedMake = (id: string, name: string, kind: 'on' | 'off') =>
  bump(sym(id, name, 'Kontakte', 'K', [up('17'), down('18')], [...makeContact(0), ...delay(kind, makeBlade)], -6.5));
const delayedBreak = (id: string, name: string, kind: 'on' | 'off') =>
  bump(sym(id, name, 'Kontakte', 'K', [up('25'), down('26')], [...breakContact(0), ...delay(kind, breakBlade)], -6.5));
/** Schaltstück des Wechslers auf der Höhe y. */
const changeBlade = (y: number) => -0.8 + ((y + 2.8) / 4.8) * 0.8;
const changeover = (): Shape[] => [L(-2.5, -H, -2.5, -2, 0, -2), L(2.5, -H, 2.5, -2), L(-0.8, -2.8, 0, 2, 0, H)];
/**
 * Wahlschalter mit Mittelstellung (z. B. «1 0 2», «H 0 A»), nach S2 im TBZ-Schema des Auftraggebers: Zuleitung 11 von
 * oben, das Schaltstück hängt in Stellung 0 frei zwischen den Festkontakten 12 (links, erste Stellung) und 14 (rechts,
 * dritte Stellung). Die Stellungsanzeige sitzt auf der Wirklinie. Rastend zeichnet die Betätigung ihre Rastung (Zacken
 * bzw. Welle beim Schloss), tastend nicht.
 */
function selector(id: string, name: string, kind: 'dreh' | 'schluessel', rest: boolean, labels: [string, string, string]): SymbolDef {
  const y = -2, at = -2;
  const drive = kind === 'dreh' ? [...turnDrive(y), ...(rest ? [L(-3.8, y, -3.2, y + 1, -2.6, y)] : [])] : lockDrive(rest)(y);
  const from = kind === 'schluessel' && !rest ? -6.2 : -4.6;
  const indicator: Shape[] = [
    T(at - 1.2, -3.9, labels[0], 1.5), T(at, -3.9, labels[1], 1.5), T(at + 1.2, -3.9, labels[2], 1.5),
    D(at - 1, -3.4, at, y), L(at, -3.4, at, y - 0.5), D(at + 1, -3.4, at, y),
    { t: 'line', closed: true, fill: true, pts: [p(at, y), p(at - 0.25, y - 0.5), p(at + 0.25, y - 0.5)] },
  ];
  return fresh(sym(id, name, 'Taster und Schalter', 'S', [up('11', 0, true), down('12', -2.5, true), down('14', 2.5, true)], [
    L(0, -H, 0, 1), L(-1.2, 1.5, -2.5, 1.5, -2.5, H), L(1.2, 1.5, 2.5, 1.5, 2.5, H), D(from, y, 0, y), ...drive, ...indicator,
  ], kind === 'dreh' ? -6 : -8.5));
}
/** Anschlüsse des Wechslers: 12 links oben, 14 rechts oben, 11 unten. */
const CHANGE_PINS = () => [up('12', -2.5), up('14', 2.5), down('11', 0)];
/** Wechsler mit Verzögerung; Anschlüsse 15/16/18 wie die übrigen verzögerten Kontakte (17/18, 25/26). */
const delayedChange = (id: string, name: string, kind: 'on' | 'off') =>
  fresh(sym(id, name, 'Kontakte', 'K', [up('16', -2.5), up('18', 2.5), down('15', 0)], [...changeover(), ...delay(kind, changeBlade)], -7.5));
/** Querstrich auf dem Schaltstück von (ax, ay) nach (bx, by), 40 % ab dem freien Ende, 1,2 mm lang (vor- bzw. nacheilend). */
function bladeMark(ax: number, ay: number, bx: number, by: number): Shape {
  const n = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / n, uy = (by - ay) / n, cx = ax + ux * n * 0.4, cy = ay + uy * n * 0.4;
  return L(cx + uy * 0.6, cy - ux * 0.6, cx - uy * 0.6, cy + ux * 0.6);
}
/** Betätigung eines Sensorschalters links, mit gestrichelter Wirklinie zum Schliesser. */
const sensorSwitch = (id: string, name: string, drive: Shape[], tagX = -8) =>
  fresh(sym(id, name, 'Sensoren', 'B', [up('13'), down('14')], [...makeContact(0), D(-4.6, 0.2, makeBlade(0.2), 0.2), ...drive], tagX));
/** Kästchen eines Wächters (Druck, Temperatur, Strömung) mit der Grösse und «>», rechte Kante an der Wirklinie. */
const watchBox = (text: string): Shape[] => [R(-8.2, -1.1, 3.6, 2.6), T(-6.4, 0.9, text, 1.8)];
/** Rechteckhöcker des Überlastrelais-Kontakts auf Höhe y, durchgezogen bis zum Schaltstück bei bx. */
const overloadBump = (y: number, bx: number): Shape => L(-5.6, y, -4.6, y, -4.6, y - 1, -3.4, y - 1, -3.4, y, bx, y);
/** Schwimmer nach TBZ-Schema: kleiner Kreis, kurz und durchgezogen am Schaltstück. */
const float = (y: number, bx: number): Shape[] => [C(-3.2, y, 0.8), L(-2.4, y, bx, y)];
/** Näherungsschalter: Raute mit senkrechtem Strich, wahlweise mit Magnet (Klammer) davor. */
const proximity = (magnet: boolean): Shape[] => [
  { t: 'line', closed: true, pts: [p(-6.6, 0.2), p(-5.6, -0.8), p(-4.6, 0.2), p(-5.6, 1.2)] }, L(-5.6, -0.8, -5.6, 1.2),
  ...(magnet ? [{ ...(R(-8, -0.8, 0.6, 2) as Extract<Shape, { t: 'line' }>), fill: true }] : []),
];

/**
 * Kästchen eines Klemmenblocks: 5 × 5 mm, Anschluss 1 (intern) oben, 2 (extern) unten, ohne Zuleitung; auf der Pfadmitte. Das Kennzeichen
 * und die Klemmennummer zeichnet die Szene; das Symbol hat darum keine Lage für das Kennzeichen. Nicht in der Auswahl.
 */
export const BLOCK_BOX: SymbolDef = bump(sym('klemmenkasten', 'Klemmenkasten', 'Klemmen und Stecker', 'X', [top('1', 0, -2.5), bottom('2', 0, 2.5)],
  [R(-2.5, -2.5, 5, 5)]));
delete BLOCK_BOX.tagAt;

/**
 * RJ45-Buchse als Klemme (einpolig, eine Linie steht für das ganze Kabel): Kästchen 5 × 5 mm wie im Klemmenblock, Anschluss 1
 * (intern) oben, 2 (extern) unten am Rand. Darin die Buchsenöffnung von vorn mit Rastnase unten und vier Kontaktstrichen oben,
 * eigene Zeichnung in dünner Linie.
 */
const rj45Jack = (): Shape[] => {
  const thin = (s: Shape): Shape => ({ ...(s as Extract<Shape, { t: 'line' }>), w: 20 });
  const opening: Shape = { t: 'line', closed: true, pts: [p(-1.6, -1.5), p(1.6, -1.5), p(1.6, 0.7), p(0.7, 0.7), p(0.7, 1.5), p(-0.7, 1.5), p(-0.7, 0.7), p(-1.6, 0.7)] };
  return [R(-2.5, -2.5, 5, 5), thin(opening), ...[-1.05, -0.35, 0.35, 1.05].map((x) => thin(L(x, -1.5, x, -0.7)))];
};

/**
 * Leuchttaster und Leuchtschalter (Auftraggeber, 08.12.2026): Betätigung, ein oder zwei Kontakte und der Leuchtmelder als ein
 * Symbol, im Polabstand nebeneinander im selben Strompfad. Kontakt 1 steht auf der Pfadmitte, der Leuchtmelder als Letzter
 * rechts. Die Wirklinie reicht von der Betätigung bis zum Schaltstück des letzten Kontakts; der Leuchtmelder (Kreis mit
 * Kreuz, 4 mm) hängt nicht daran. Anschlüsse: allein Schliesser 13/14 bzw. Öffner 21/22 wie bei den Tastern, zu zweit nach
 * Ordnungsziffer (11/12 oder 13/14, dann 21/22 oder 23/24); Leuchtmelder X1/X2. Ohne Leuchtmelder (`lamp` aus) bleibt
 * dieselbe Zeichnung aus Betätigung und Kontakten: Taster und Schalter mit zwei Kontakten.
 */
type IlluminatedContact = 'make' | 'break';
const LAMP_R = 2;
function illuminated(id: string, name: string, latching: boolean, contacts: IlluminatedContact[], lamp = true): SymbolDef {
  const names = (kind: IlluminatedContact, i: number): [string, string] => {
    if (contacts.length === 1) return kind === 'make' ? ['13', '14'] : ['21', '22'];
    return kind === 'make' ? [`${i + 1}3`, `${i + 1}4`] : [`${i + 1}1`, `${i + 1}2`];
  };
  // Höhe der Wirklinie wie bei den Tastern: am Schliesser 0,2 mm, am Öffner auf der Mitte.
  const y = BLADES[contacts[0]!].y;
  const last = contacts.length - 1, lampX = contacts.length * P;
  const leg = LAMP_R / Math.SQRT2;
  const drive: Shape[] = latching
    ? [L(-5, y - 1.7, -5, y + 1.7), L(-4, y, -3.4, y + 1, -2.8, y)]
    : [L(-4.4, y - 1.7, -5, y - 1.7, -5, y + 1.7, -4.4, y + 1.7)];
  return fresh(sym(id, name, 'Taster und Schalter', 'S', [
    ...contacts.flatMap((kind, i) => { const [a, b] = names(kind, i); return [up(a, i * P), down(b, i * P)]; }),
    ...(lamp ? [up('X1', lampX, true), down('X2', lampX, true)] : []),
  ], [
    ...contacts.flatMap((kind, i) => BLADES[kind].draw(i * P)),
    D(-5, y, BLADES[contacts[last]!].at(last * P, y), y), ...drive,
    ...(lamp ? [L(lampX, -H, lampX, -LAMP_R), C(lampX, 0, LAMP_R), L(lampX - leg, -leg, lampX + leg, leg), L(lampX + leg, -leg, lampX - leg, leg), L(lampX, LAMP_R, lampX, H)] : []),
  ], -6.5));
}
const ILLUMINATED: [suffix: string, name: string, contacts: IlluminatedContact[]][] = [
  ['s', 'Schliesser', ['make']], ['oe', 'Öffner', ['break']], ['s-s', 'Schliesser und Schliesser', ['make', 'make']],
  ['s-oe', 'Schliesser und Öffner', ['make', 'break']], ['oe-oe', 'Öffner und Öffner', ['break', 'break']],
];

/**
 * Bauteile der Elektronik: stehend, Anschlüsse oben und unten bei ±5 mm wie die Schaltglieder, weitere Anschlüsse rechts.
 * Darstellung gebräuchlich und ungeprüft, Kennbuchstaben nach IEC 81346-2:2019 (Vorschlag, ungeprüft).
 */
const part = (id: string, name: string, letter: string, [a, b]: [string, string], body: Shape[], extra: Pin[] = []) =>
  fresh(sym(id, name, 'Elektronik', letter, [up(a), down(b), ...extra], body, -3.5));
/** Gefüllte Pfeilspitze bei (x, y) in Richtung (dx, dy). */
const arrowHead = (x: number, y: number, dx: number, dy: number): Shape => {
  const n = Math.hypot(dx, dy), ux = dx / n, uy = dy / n, bx = x - ux * 0.8, by = y - uy * 0.8;
  return { t: 'line', closed: true, fill: true, pts: [p(x, y), p(bx - uy * 0.35, by + ux * 0.35), p(bx + uy * 0.35, by - ux * 0.35)] };
};
const resistorBody = (): Shape[] => [L(0, -H, 0, -2.5), R(-1, -2.5, 2, 5), L(0, 2.5, 0, H)];
/** Platten des ungepolten Kondensators; beim Elko ist die obere («+») ein hohler Balken. */
const capacitorBody = (): Shape[] => [L(0, -H, 0, -0.6), L(-2, -0.6, 2, -0.6), L(-2, 0.6, 2, 0.6), L(0, 0.6, 0, H)];
/** Diode von der Anode (oben) zur Kathode: offenes Dreieck mit Querstrich, bei der Z-Diode mit Haken. */
const diodeBody = (bar: Shape = L(-1.5, 1.2, 1.5, 1.2)): Shape[] => [
  L(0, -H, 0, -1.5), { t: 'line', closed: true, pts: [p(-1.5, -1.5), p(1.5, -1.5), p(0, 1.2)] }, bar, L(0, 1.2, 0, H),
];
/** Lichtpfeil der LED, vom Dreieck weg nach rechts unten. */
const ray = (x: number, y: number): Shape[] => [L(x, y, x + 1.6, y + 1.2), arrowHead(x + 1.8, y + 1.35, 4, 3)];

export const LIBRARY: SymbolDef[] = [
  redraw(bump(sym('ls-1p', 'Leitungsschutzschalter 1-polig', 'Schutzorgane', 'F', polePins([['1', '2']]), protector(0, { latch: true }), protectorTag(1)))),
  redraw(bump(v2(sym('ls-3p', 'Leitungsschutzschalter 3-polig', 'Schutzorgane', 'F', polePins(three), [...protector(-P, { latch: true }), ...followers(3), ...link(3)], protectorTag(3))))),
  redraw(bump(v2(sym('ls-1p-nt', 'Leitungsschutzschalter 1-polig mit Neutralleitertrenner', 'Schutzorgane', 'F', polePins([['1', '2'], NEUTRAL]), [...protector(0, { latch: true }), ...followers(2), ...link(2)], protectorTag(2))))),
  redraw(bump(v2(sym('ls-3p-nt', 'Leitungsschutzschalter 3-polig mit Neutralleitertrenner', 'Schutzorgane', 'F', polePins([...three, NEUTRAL]), [...protector(-P, { latch: true }), ...followers(4), ...link(4)], protectorTag(4))))),
  fresh(sym('ls-2p', 'Leitungsschutzschalter 2-polig', 'Schutzorgane', 'F', polePins([['1', '2'], ['3', '4']]), [...protector(0, { latch: true }), ...followers(2), ...link(2)], protectorTag(2))),
  fresh(sym('ls-4p', 'Leitungsschutzschalter 4-polig', 'Schutzorgane', 'F', polePins([...three, ['7', '8']]), [...protector(-P, { latch: true }), ...followers(4), ...link(4)], protectorTag(4))),
  redraw(bump(v2(sym('fi-4p', 'FI-Schutzschalter 4-polig', 'Schutzorgane', 'F', polePins([...three, NEUTRAL]), [...protector(-P, { rcd: true }), ...followers(4), ...link(4)], protectorTag(4))))),
  redraw(bump(v2(sym('fi-2p', 'FI-Schutzschalter 2-polig', 'Schutzorgane', 'F', polePins([['1', '2'], NEUTRAL]), [...protector(0, { rcd: true }), ...followers(2), ...link(2)], protectorTag(2))))),
  redraw(bump(v2(sym('fils-2p', 'FI/LS-Schalter 2-polig', 'Schutzorgane', 'F', polePins([['1', '2'], NEUTRAL]), [...protector(0, { latch: true, rcd: true }), ...followers(2), ...link(2)], protectorTag(2))))),
  redraw(bump(v2(sym('fils-4p', 'FI/LS-Schalter 4-polig', 'Schutzorgane', 'F', polePins([...three, NEUTRAL]), [...protector(-P, { latch: true, rcd: true }), ...followers(4), ...link(4)], protectorTag(4))))),
  bump(sym('sicherung', 'Sicherung', 'Schutzorgane', 'F', polePins([['1', '2']]), [L(0, -H, 0, H), R(-1, -2.5, 2, 5)])),
  fresh(sym('sicherung-2p', 'Sicherung 1P+N', 'Schutzorgane', 'F', polePins([['1', '2'], NEUTRAL]), poles(2, fuse), -3.5)),
  bump(v2(sym('sicherung-3p', 'Sicherung 3-polig', 'Schutzorgane', 'F', polePins(three), poles(3, (x) => [L(x, -H, x, H), R(x - 1, -2.5, 2, 5)]), -8.5))),
  redraw(bump(v2(sym('ls-3x1p', 'Sicherungsgruppe 3 × LS 1-polig', 'Schutzorgane', 'F', polePins(three), poles(3, (x) => protector(x, { latch: true })), protectorTag(3))))),
  // Motorschutzschalter wie die LS-Familie: Schaltstück mit Kreuz (magnetischer Auslöser), darunter die Thermoelemente im
  // Kasten; Anschlüsse bei ±7,5 mm, weil das Thermoelement unter dem Schaltstück Platz braucht.
  bump(v2(sym('motorschutz-3p', 'Motorschutzschalter 3-polig', 'Schutzorgane', 'Q', three.flatMap(([a, b], i) => [top(a, (i - 1) * P, -7.5, true), bottom(b, (i - 1) * P, 7.5, true)]), [
    ...poles(3, (x) => [L(x, -7.5, x, -4.5), L(x - 0.6, -5.1, x + 0.6, -3.9), L(x + 0.6, -5.1, x - 0.6, -3.9), L(x - 2, -4, x, -0.5, x, 0.5), thermal(x, 0.5), L(x, 5, x, 7.5)]),
    D(-P - 4, -2.3, P - 1, -2.3), L(-P - 4, -4.3, -P - 4, -0.3), R(-P - 2.5, 1, 2 * P + 5.5, 3.5), T(P + 4, 2.75, 'I>', 2.2, 'start'),
  ], -P - 6))),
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
  // Remanenzrelais: Zusatzfeld mit Schrägstrich (Tabellenbuch des Auftraggebers).
  fresh(sym('relais-remanenz', 'Remanenzrelais', 'Schütze und Relais', 'K', coilPins(), [...coil(), field(-7), L(-7, 2.5, -4, -2.5)], -8)),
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
  // Paket 3 der Symbolergänzung (02.12.2026): weitere Kontaktarten, gebräuchliche Darstellung, ungeprüft.
  fresh(sym('schliesser-voreilend', 'Schliesser voreilend', 'Kontakte', 'K', [up('13'), down('14')], [...makeContact(0), bladeMark(-2, -1.5, 0, 2)])),
  fresh(sym('oeffner-nacheilend', 'Öffner nacheilend', 'Kontakte', 'K', [up('21'), down('22')], [...breakContact(0), bladeMark(1.6, -2.8, 0, 2)])),
  delayedChange('wechsler-ansprech', 'Wechsler ansprechverzögert', 'on'),
  delayedChange('wechsler-rueckfall', 'Wechsler rückfallverzögert', 'off'),
  // Wischkontakt: Schaltstück mit kurzem Haken am freien Ende, schliesst nur kurz beim Ansprechen.
  fresh(sym('wischer', 'Wischkontakt', 'Kontakte', 'K', [up('13'), down('14')], [...makeContact(0), L(-2, -1.5, -2.9, -1.0, -2.6, -0.3)])),
  // Kontakt des Überlastrelais nach TBZ-Schema: Rechteckhöcker durchgezogen am Schaltstück; Schutz F, Funktion contact.
  fresh(sym('ueberlast-oe', 'Überlastrelais-Kontakt Öffner', 'Kontakte', 'F', [up('95'), down('96')], [...breakContact(0), overloadBump(0, breakBlade(0))], -6.5)),
  fresh(sym('ueberlast-s', 'Überlastrelais-Kontakt Schliesser', 'Kontakte', 'F', [up('97'), down('98')], [...makeContact(0), overloadBump(0.2, makeBlade(0.2))], -6.5)),
  // Taster: Betätigung durch Drücken («E»), nach Tabellenbuch und MEZ-Karte des Auftraggebers (02.12.2026).
  redraw(bump(sym('taster-s', 'Taster Schliesser', 'Taster und Schalter', 'S', [up('13'), down('14')], [...makeContact(0), D(-5, 0.2, -1.1, 0.2), L(-4.4, -1.5, -5, -1.5, -5, 1.9, -4.4, 1.9)], -6.5))),
  redraw(bump(sym('taster-oe', 'Taster Öffner', 'Taster und Schalter', 'S', [up('21'), down('22')], [...breakContact(0), D(-5, 0, 0.6, 0), L(-4.4, -1.8, -5, -1.8, -5, 1.8, -4.4, 1.8)], -6.5))),
  bump(sym('schalter', 'Schalter rastend', 'Taster und Schalter', 'S', [up('13'), down('14')], [...makeContact(0), D(-5, 0.2, -1.1, 0.2), L(-5, -1.5, -5, 1.9), L(-4, 0.2, -3.4, 1.2, -2.8, 0.2)], -6.5)),
  // Rastender Schalter mit Öffner: Betätigung und Rastung wie `schalter`, auf der Wirklinie des Öffners (Auftraggeber 03.12.2026).
  fresh(sym('schalter-oe', 'Schalter rastend Öffner', 'Taster und Schalter', 'S', [up('21'), down('22')], [...breakContact(0), D(-5, 0, breakBladeX(0, 0), 0), L(-5, -1.8, -5, 1.8), L(-4, 0, -3.4, 1, -2.8, 0)], -6.5)),
  // Leuchttaster und rastende Leuchtschalter: Kontakte und Leuchtmelder nebeneinander im selben Pfad (Auftraggeber 08.12.2026).
  // Taster und rastende Schalter mit zwei Kontakten, ohne Leuchtmelder (Auftraggeber 08.12.2026).
  ...ILLUMINATED.filter(([, , kinds]) => kinds.length === 2).map(([suffix, contacts, kinds]) => illuminated(`taster-${suffix}`, `Taster ${contacts}`, false, kinds, false)),
  ...ILLUMINATED.filter(([, , kinds]) => kinds.length === 2).map(([suffix, contacts, kinds]) => illuminated(`schalter-${suffix}`, `Schalter rastend ${contacts}`, true, kinds, false)),
  ...ILLUMINATED.map(([suffix, contacts, kinds]) => illuminated(`leuchttaster-${suffix}`, `Leuchttaster ${contacts}`, false, kinds)),
  ...ILLUMINATED.map(([suffix, contacts, kinds]) => illuminated(`leuchtschalter-${suffix}`, `Leuchtschalter rastend ${contacts}`, true, kinds)),
  fresh(sym('notaus-oe', 'Not-Halt Öffner', 'Taster und Schalter', 'S', [up('11'), down('12')], actuated('break', mushroom, true), -7)),
  fresh(sym('notaus-s', 'Not-Halt Schliesser', 'Taster und Schalter', 'S', [up('13'), down('14')], actuated('make', mushroom, true), -7)),
  // Positionsschalter: Kennbuchstabe B nach IEC 81346-2:2019 (Erfassen einer Position), Auftraggeber 02.12.2026.
  fresh(sym('endschalter-s', 'Positionsschalter Schliesser', 'Taster und Schalter', 'B', [up('13'), down('14')], [...makeContact(0), cam('make')], -3.5)),
  fresh(sym('endschalter-oe', 'Positionsschalter Öffner', 'Taster und Schalter', 'B', [up('21'), down('22')], [...breakContact(0), cam('break')], -3.5)),
  fresh(sym('schluesselschalter', 'Schlüsselschalter', 'Taster und Schalter', 'S', [up('13'), down('14')], actuated('make', lockDrive(true)), -8.5)),
  fresh(sym('drehschalter', 'Drehschalter', 'Taster und Schalter', 'S', [up('13'), down('14')], actuated('make', turnDrive, true), -6)),
  fresh(sym('schluesseltaster', 'Schlüsseltaster', 'Taster und Schalter', 'S', [up('13'), down('14')], actuated('make', lockDrive(false), false, -6.2), -8.5)),
  fresh(sym('drehtaster', 'Drehtaster', 'Taster und Schalter', 'S', [up('13'), down('14')], actuated('make', turnDrive), -6)),
  // Dieselben Betätigungen mit Wechselkontakt 11/12/14 (Auftraggeber 02.12.2026).
  fresh(sym('schluesselschalter-w', 'Schlüsselschalter mit Wechsler', 'Taster und Schalter', 'S', CHANGE_PINS(), actuated('change', lockDrive(true)), -8.5)),
  fresh(sym('schluesseltaster-w', 'Schlüsseltaster mit Wechsler', 'Taster und Schalter', 'S', CHANGE_PINS(), actuated('change', lockDrive(false), false, -6.2), -8.5)),
  fresh(sym('drehschalter-w', 'Drehschalter mit Wechsler', 'Taster und Schalter', 'S', CHANGE_PINS(), actuated('change', turnDrive, true), -6)),
  fresh(sym('drehtaster-w', 'Drehtaster mit Wechsler', 'Taster und Schalter', 'S', CHANGE_PINS(), actuated('change', turnDrive), -6)),
  // Drei Stellungen, rastend (Schalter) und tastend (Taster), Auftraggeber 02.12.2026.
  selector('drehschalter-102', 'Drehschalter 1-0-2', 'dreh', true, ['1', '0', '2']),
  selector('drehschalter-h0a', 'Drehschalter Hand-0-Auto', 'dreh', true, ['H', '0', 'A']),
  selector('drehtaster-102', 'Drehtaster 1-0-2', 'dreh', false, ['1', '0', '2']),
  selector('drehtaster-h0a', 'Drehtaster Hand-0-Auto', 'dreh', false, ['H', '0', 'A']),
  selector('schluesselschalter-102', 'Schlüsselschalter 1-0-2', 'schluessel', true, ['1', '0', '2']),
  selector('schluesselschalter-h0a', 'Schlüsselschalter Hand-0-Auto', 'schluessel', true, ['H', '0', 'A']),
  selector('schluesseltaster-102', 'Schlüsseltaster 1-0-2', 'schluessel', false, ['1', '0', '2']),
  selector('schluesseltaster-h0a', 'Schlüsseltaster Hand-0-Auto', 'schluessel', false, ['H', '0', 'A']),
  bump(sym('klemme', 'Klemme', 'Klemmen und Stecker', 'X', [top('1', 0, -2.5), bottom('2', 0, 2.5)], [L(0, -2.5, 0, -1), C(0, 0, 1), L(0, 1, 0, 2.5)], -2)),
  bump(sym('steckverbinder', 'Steckverbinder', 'Klemmen und Stecker', 'X', [up('1'), down('2')], [L(0, -H, 0, -1.5), A(0, 0, 1.5, 180, 360), L(0, 0, 0, H), C(0, 0, 0.5, true)])),
  fresh(sym('rj45', 'RJ45-Buchse', 'Klemmen und Stecker', 'X', [top('1', 0, -2.5), bottom('2', 0, 2.5)], rj45Jack())),
  networkSwitch(5),
  networkSwitch(8),
  // Netzteil: L und N auf den einphasigen Plätzen (0 und 5 mm), die Ausgänge darunter.
  bump(sym('netzteil', 'Netzteil AC/DC', 'Stromversorgung', 'T', [top('L', 0, -7.5, true), top('N', P, -7.5, true), bottom('+', 0, 7.5, true), bottom('-', P, 7.5, true)], [
    L(0, -7.5, 0, -5), L(P, -7.5, P, -5), R(-2.5, -5, 10, 10), L(-2.5, 5, 7.5, -5), T(0, -2, '~', 3), T(P, 2.5, '=', 3), L(0, 5, 0, 7.5), L(P, 5, P, 7.5),
  ], -4.5)),
  bump(v2(sym('trafo', 'Transformator', 'Stromversorgung', 'T', [top('1.1', 0, -7.5, true), bottom('2.1', 0, 7.5, true), top('1.2', P, -7.5), bottom('2.2', P, 7.5)], [
    L(0, -7.5, 0, -6, P / 2, -6, P / 2, -4.75), L(P, -7.5, P, -6, P / 2, -6), C(P / 2, -2, 2.75), C(P / 2, 2, 2.75),
    L(P / 2, 4.75, P / 2, 6, 0, 6, 0, 7.5), L(P / 2, 6, P, 6, P, 7.5),
  ]))),
  bump(v2(sym('motor-3ph', 'Drehstrommotor', 'Motoren', 'M', [top('U1', -P, -7.5, true), top('V1', 0, -7.5, true), top('W1', P, -7.5, true), pin('PE', 10, 0, 'right')],
    [...[-P, 0, P].map((x) => motorLead(x, -7.5)), motorPe(), ...motorBody('3~')], -7))),
  // Wechselstrommotor: U1 und U2 auf den Plätzen von L und N, der Kreis mittig dazwischen.
  bump(sym('motor-1ph', 'Wechselstrommotor', 'Motoren', 'M', [top('U1', 0, -7.5, true), top('U2', P, -7.5, true)], [
    L(0, -7.5, 0, -4.9), L(P, -7.5, P, -4.9), C(P / 2, 0, MOTOR_R), T(P / 2, -0.5, 'M', 3.5), T(P / 2, 3, '1~', 2.2),
  ], -4.5)),
  bump(v2(sym('motor-3ph-6', 'Drehstrommotor 6 Anschlüsse', 'Motoren', 'M', [
    ...['U1', 'V1', 'W1'].map((n, i) => top(n, (i - 1) * P, -7.5, true)), ...['W2', 'U2', 'V2'].map((n, i) => bottom(n, (i - 1) * P, 7.5, true)), pin('PE', 10, 0, 'right'),
  ], [...[-P, 0, P].flatMap((x) => [motorLead(x, -7.5), motorLead(x, 7.5)]), motorPe(), ...motorBody('3~')], -7))),
  // Frequenzumrichter: Netz auf den Plätzen L1 bis L3 und PE, Motorabgang darunter auf denselben Plätzen.
  bump(v2(sym('frequenzumrichter', 'Frequenzumrichter', 'Stromversorgung', 'T', [
    ...['L1', 'L2', 'L3'].map((n, i) => top(n, (i - 1) * P, -7.5, true)), pin('PE', 3 * P, -7.5, 'up'),
    ...['U', 'V', 'W'].map((n, i) => bottom(n, (i - 1) * P, 7.5, true)), { ...pin('PE', 3 * P, 7.5, 'down'), id: 'PE2' },
  ], [
    ...[-P, 0, P, 3 * P].flatMap((x) => [L(x, -7.5, x, -5), L(x, 5, x, 7.5)]), R(-7.5, -5, 25, 10), L(-7.5, 5, 17.5, -5), T(-1.5, -1.5, '~ f1', 3), T(12, 3, '~ f2', 3),
  ], -9.5))),
  bump(sym('meldeleuchte', 'Meldeleuchte', 'Meldegeräte', 'P', [top('X1', 0, -7.5, true), bottom('X2', 0, 7.5, true)], [
    L(0, -7.5, 0, -2.5), C(0, 0, 2.5), L(-1.75, -1.75, 1.75, 1.75), L(1.75, -1.75, -1.75, 1.75), L(0, 2.5, 0, 7.5),
  ], -4)),
  fresh(sym('meldeleuchte-blink', 'Meldeleuchte blinkend', 'Meldegeräte', 'P', [top('X1', 0, -7.5, true), bottom('X2', 0, 7.5, true)], [
    L(0, -7.5, 0, -2.5), C(0, 0, 2.5), L(-1.75, -1.75, 1.75, 1.75), L(1.75, -1.75, -1.75, 1.75), L(0, 2.5, 0, 7.5),
    // Blinkzeichen: zwei kurze Strahlen oben links und rechts.
    L(-2.4, -2.4, -3.3, -3.3), L(2.4, -2.4, 3.3, -3.3),
  ], -4.5)),
  // Sensor: Versorgung BN und BU in der Pfadmitte, Schaltausgang BK 5 mm rechts davon.
  bump(sym('sensor-3l', 'Sensor 3-Leiter', 'Sensoren', 'B', [top('BN', 0, -7.5, true), bottom('BU', 0, 7.5, true), bottom('BK', P, 7.5, true)], [
    L(0, -7.5, 0, -5), R(-2.5, -5, 10, 10), L(2.5, -2.5, 5, 0, 2.5, 2.5, 0, 0, 2.5, -2.5), L(0, 5, 0, 7.5), L(P, 5, P, 7.5),
  ], -4.5)),
  // Wächter nach Tabellenbuch des Auftraggebers: Grösse mit «>» im Kästchen.
  sensorSwitch('druckwaechter', 'Druckwächter', watchBox('p>'), -9),
  sensorSwitch('temperaturwaechter', 'Temperaturwächter', watchBox('ϑ>'), -9),
  sensorSwitch('stroemungswaechter', 'Strömungswächter', watchBox('v>'), -9),
  // Schwimmerschalter nach TBZ-Schema, Schliesser und Öffner.
  fresh(sym('schwimmerschalter-s', 'Schwimmerschalter Schliesser', 'Sensoren', 'B', [up('13'), down('14')], [...makeContact(0), ...float(0.2, makeBlade(0.2))], -5)),
  fresh(sym('schwimmerschalter-oe', 'Schwimmerschalter Öffner', 'Sensoren', 'B', [up('21'), down('22')], [...breakContact(0), ...float(0, breakBlade(0))], -5)),
  sensorSwitch('naeherungsschalter', 'Näherungsschalter', proximity(false)),
  sensorSwitch('naeherungsschalter-magnet', 'Näherungsschalter magnetisch', proximity(true), -9),
  part('widerstand', 'Widerstand', 'R', ['1', '2'], resistorBody()),
  part('potentiometer', 'Potentiometer', 'R', ['1', '2'], [...resistorBody(), L(H, 0, 1, 0), arrowHead(1, 0, -1, 0)], [pin('3', H, 0, 'right')]),
  part('kondensator', 'Kondensator', 'C', ['1', '2'], capacitorBody()),
  part('elko', 'Elektrolytkondensator', 'C', ['+', '-'], [L(0, -H, 0, -1.3), R(-2, -1.3, 4, 0.8), L(-2, 0.6, 2, 0.6), L(0, 0.6, 0, H)]),
  part('spule', 'Spule (Induktivität)', 'R', ['1', '2'], [L(0, -H, 0, -3), ...[-2.25, -0.75, 0.75, 2.25].map((y) => A(0, y, 0.75, -90, 90)), L(0, 3, 0, H)]),
  part('diode', 'Diode', 'R', ['A', 'K'], diodeBody()),
  part('z-diode', 'Z-Diode', 'R', ['A', 'K'], diodeBody(L(-1.5, 0.3, -1.5, 1.2, 1.5, 1.2))),
  part('led', 'LED', 'P', ['A', 'K'], [...diodeBody(), ...ray(1.6, -1.2), ...ray(1.4, 0)]),
  bump(sym('abbruch', 'Abbruchstelle', 'Verweise', '', [bottom('1', 0, 2.5, true)], [L(0, 2.5, 0, -1), L(-1.5, -1, 0, -3.5, 1.5, -1, -1.5, -1)])),
  bump(sym('pe', 'Schutzleiter PE', 'Potenziale und Erdung', '', [top('PE', 0, -5, true)], [L(0, -5, 0, -1), C(0, 1.5, 3), L(-2, -0.5, 2, -0.5), L(0, -1, 0, -0.5), L(-1.3, 1, 1.3, 1), L(-0.6, 2.5, 0.6, 2.5)])),
  bump(sym('erde', 'Erdung', 'Potenziale und Erdung', '', [top('E', 0, -5, true)], [L(0, -5, 0, 0), L(-3, 0, 3, 0), L(-2, 1.2, 2, 1.2), L(-1, 2.4, 1, 2.4)])),
  bump(sym('n', 'Neutralleiter N', 'Potenziale und Erdung', '', [top('N', 0, -5, true)], [L(0, -5, 0, 0), C(0, 1, 1), T(3, 2, 'N', 2.5, 'start')])),
];
