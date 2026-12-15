import type { Pt } from './geometry';
import type { SymbolDef, SymbolShape as Shape } from './symbols';

/**
 * Bibliothek «Front 22 mm»: Frontansichten von Befehls- und Meldegeräten für die Bohrung 22,5 mm, selbst gezeichnet,
 * ohne Herstellervorlage und ohne Logo. Masse in wirklichen Millimetern (die Seite zeichnet sie im Massstab), Einfügepunkt =
 * Mitte der Bohrung. Jede Ansicht zeigt die Bohrung (Kreis 22,5 mm) und die sichtbare Betätigung; deren Masse sind geschätzt
 * (Freigabe des Auftraggebers vom 15.12.2026), daher `unverified`. Linienbreiten wachsen mit dem Massstab der Seite: Kein
 * Abstand in der Zeichnung ist kleiner als rund 2 mm, damit sie auch bei 1:5 lesbar bleibt. Keine Texte, weil sie im
 * Massstab unlesbar klein würden; Kennzeichen und Bezeichnung setzt die Szene (`frontLabelShapes`).
 */
const mm = (v: number) => Math.round(v * 100);
const p = (x: number, y: number): Pt => [mm(x), mm(y)];
const L = (...c: number[]): Shape => ({ t: 'line', pts: Array.from({ length: c.length / 2 }, (_, i) => p(c[2 * i]!, c[2 * i + 1]!)) });
const C = (x: number, y: number, r: number, fill = false): Shape => ({ t: 'circle', c: p(x, y), r: mm(r), ...(fill ? { fill } : {}) });
const A = (r: number, from: number, to: number): Shape => ({ t: 'arc', c: [0, 0], r: mm(r), from, to });
const polygon = (pts: [number, number][], fill = false): Shape => ({ t: 'line', closed: true, pts: pts.map(([x, y]) => p(x, y)), ...(fill ? { fill } : {}) });

/** Halbmesser der Bohrung 22,5 mm. */
const HOLE = 11.25;
/** Sichtbarer Betätiger (Knopf, Linse, Drehknopf), geschätzt: Durchmesser 18 mm. */
const KNOB = 9;
/** Stellungsmarken ausserhalb der Bohrung, wie auf dem Frontring. */
const TICK_IN = 13.5, TICK_OUT = 16.5;

/** Richtung zum Winkel `a` in Grad ab 12 Uhr im Uhrzeigersinn (y nach unten). */
const dir = (a: number): [number, number] => [Math.sin((a * Math.PI) / 180), -Math.cos((a * Math.PI) / 180)];
/** Winkel `a` (ab 12 Uhr) als Winkel eines Bogens (ab der x-Achse, im Uhrzeigersinn). */
const arcAngle = (a: number) => (a + 270) % 360;

const hole = (): Shape => C(0, 0, HOLE);
const knob = (): Shape => C(0, 0, KNOB);
/** Lampe: Kreis mit Kreuz, das Kreuz reicht bis an den Kreis. */
const lamp = (r: number): Shape[] => { const d = r / Math.SQRT2; return [C(0, 0, r), L(-d, -d, d, d), L(d, -d, -d, d)]; };
/** Griffsteg quer über den Drehknopf in Stellung `a`, 4 mm breit; der Punkt zeigt die Zeigerseite. */
function lever(a: number): Shape[] {
  const [ux, uy] = dir(a), [nx, ny] = [-uy, ux], half = 8.75, w = 2;
  const corner = (s: number, t: number): [number, number] => [s * half * ux + t * w * nx, s * half * uy + t * w * ny];
  return [polygon([corner(1, 1), corner(1, -1), corner(-1, -1), corner(-1, 1)]), C(6 * ux, 6 * uy, 1, true)];
}
const ticks = (...angles: number[]): Shape[] => angles.map((a) => { const [x, y] = dir(a); return L(TICK_IN * x, TICK_IN * y, TICK_OUT * x, TICK_OUT * y); });
/** Pfeilspitze am Punkt des Bogens mit Radius `r` bei Winkel `a` (ab 12 Uhr), Spitze in Richtung wachsender (`cw`) bzw. fallender Winkel. */
function arrowHead(r: number, a: number, cw: boolean): Shape {
  const [x, y] = dir(a).map((v) => v * r) as [number, number];
  const [ux, uy] = dir(a);
  // Tangente im Uhrzeigersinn: (-uy, ux); die Schenkel zeigen zurück und je 30° nach innen und aussen.
  const s = cw ? 1 : -1, tx = -uy * s, ty = ux * s, len = 2.5, c = Math.cos(Math.PI / 6), sn = Math.sin(Math.PI / 6);
  const back = (k: number): [number, number] => [x - len * (tx * c - k * ty * sn), y - len * (ty * c + k * tx * sn)];
  const [ax, ay] = back(1), [bx, by] = back(-1);
  return L(ax, ay, x, y, bx, by);
}
/** Bogenpfeil auf dem Radius `r` von Winkel `from` nach `to` (ab 12 Uhr), Spitze bei `to`. */
function turnArrow(r: number, from: number, to: number): Shape[] {
  const cw = to > from;
  return [A(r, arcAngle(Math.min(from, to)), arcAngle(Math.min(from, to)) + Math.abs(to - from)), arrowHead(r, to, cw)];
}

function view(name: string, title: string, letter: string, geometry: Shape[]): SymbolDef {
  const top = Math.min(...geometry.map((g) => (g.t === 'line' ? Math.min(...g.pts.map((q) => q[1])) : g.t === 'text' ? g.at[1] - g.size : g.c[1] - g.r)));
  return {
    format: 1, id: `front22-view:${name}`, version: 1, name: title, category: 'Front 22 mm', letter, pins: [], geometry: [hole(), ...geometry],
    tagAt: { at: [0, Math.min(top, -mm(HOLE)) - 100], anchor: 'middle' },
    source: 'Voltaro, eigene Zeichnung; Bohrung 22,5 mm, Betätigung geschätzt', license: 'proprietär', author: 'Voltaro', review: 'unverified',
  };
}

export const FRONT22: SymbolDef[] = [
  // Flacher Drucktaster: Knopf bündig im Frontring, nur sein Umriss.
  view('drucktaster-flach', 'Drucktaster flach', 'S', [knob()]),
  // Erhabener Drucktaster: zusätzlich die vorstehende Kuppe.
  view('drucktaster-erhaben', 'Drucktaster erhaben', 'S', [knob(), C(0, 0, 6)]),
  // Leuchttaster: Knopf mit Lampe (Kreis mit Kreuz) darin.
  view('leuchttaster', 'Leuchttaster', 'S', [knob(), ...lamp(4.5)]),
  // Leuchtschalter rastend: wie der Leuchttaster, mit Rastbogen unter der Lampe (Kennzeichnung, keine Herstelleransicht).
  view('leuchtschalter', 'Leuchtschalter rastend', 'S', [knob(), ...lamp(4.5), A(6.75, 30, 150)]),
  // Wahlschalter: Drehknopf mit Griffsteg, Marken für die Stellungen auf dem Frontring.
  view('wahlschalter-2', 'Wahlschalter 2 Stellungen', 'S', [knob(), ...lever(-45), ...ticks(-45, 45)]),
  view('wahlschalter-3', 'Wahlschalter 3 Stellungen', 'S', [knob(), ...lever(0), ...ticks(-45, 0, 45)]),
  // Schlüsselschalter: Schliesszylinder mit Schlüsselschlitz.
  view('schluesselschalter', 'Schlüsselschalter', 'S', [knob(), C(0, 0, 5.5), polygon([[-1, -3.5], [1, -3.5], [1, 3.5], [-1, 3.5]], true)]),
  // Drehtaster: Drehknopf mit Griffsteg, Marken 0 und 45°, Pfeil der Rückstellung in die Ruhelage.
  view('drehtaster', 'Drehtaster', 'S', [knob(), ...lever(0), ...ticks(0, 45), ...turnArrow(15, 35, 10)]),
  // Not-Halt: Pilz 40 mm, grösser als die Bohrung, mit Pfeilen der Entriegelung durch Drehen.
  view('notaus', 'Not-Halt', 'S', [C(0, 0, 20), ...turnArrow(16, -60, -15), ...turnArrow(16, 120, 165)]),
  // Meldeleuchte: Linse als Lampe (Kreis mit Kreuz) in Knopfgrösse.
  view('meldeleuchte', 'Meldeleuchte', 'P', [...lamp(KNOB)]),
  // Summer: Gehäuse mit Schallöffnungen.
  view('summer', 'Summer', 'H', [knob(), C(0, 0, 1, true), ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => C(3.5 * x!, 3.5 * y!, 1, true))]),
];

/** Ansichten je Grundform der Schemasymbole der Grundbibliothek (`library.ts`); erste passende Regel gilt. */
const SUGGESTIONS: [test: (id: string) => boolean, views: string[]][] = [
  [(id) => /^taster-(s|oe)(-(s|oe))?$/.test(id), ['drucktaster-flach', 'drucktaster-erhaben']],
  [(id) => id.startsWith('leuchttaster-'), ['leuchttaster']],
  [(id) => id.startsWith('leuchtschalter-'), ['leuchtschalter']],
  [(id) => id.startsWith('notaus-'), ['notaus']],
  [(id) => id.startsWith('meldeleuchte'), ['meldeleuchte']],
  [(id) => id.startsWith('schluessel'), ['schluesselschalter']],
  [(id) => id === 'drehtaster' || id === 'drehtaster-w', ['drehtaster']],
  [(id) => id === 'drehschalter' || id === 'drehschalter-w', ['wahlschalter-2']],
  [(id) => /^dreh(schalter|taster)-(102|h0a)$/.test(id), ['wahlschalter-3']],
];

/**
 * Passende Frontansichten zu einem Schemasymbol (Kennung mit oder ohne `@version`), etwa für den Vorschlag beim Platzieren
 * auf einer Frontseite. Nur Symbole der Grundbibliothek; sonst leer.
 */
export function frontSuggestions(schematicSymbolKey: string): string[] {
  const id = schematicSymbolKey.split('@')[0]!;
  if (!id.startsWith('basis:')) return [];
  const slug = id.slice('basis:'.length);
  return (SUGGESTIONS.find(([test]) => test(slug))?.[1] ?? []).map((n) => `front22-view:${n}`);
}
