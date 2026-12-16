import { GRID } from './entities';
import { textWidth } from './layout';
import type { SymbolDef, SymbolShape as Shape } from './symbols';
import { WAGO_LOGO_SIZE, wagoLogo } from './wago-logo';

/** Klemme der Front: Nummer und Bezeichnung, beides darf fehlen. */
export interface Clamp { number: string; label: string }
export interface FrontSpec {
  type: string; clamps: Clamp[][]; /** Breite in mm. */ width: number;
  /** Klemmen nur am unteren Rand. */
  low?: boolean;
  /** Flachbandstecker über den Klemmen. */
  plug?: boolean;
  /** Controller und Koppler: SUB-D oben, Netzwerkbuchsen unten (`jacks`) und allenfalls oben (`upper`). */
  controller?: { plugs: string[]; jacks: string[]; upper?: string[] };
  /** Streifen mit Steckern und Buchsen liegt zurück: senkrechte Linie an seiner Kante (Controller PFC). */
  step?: boolean;
}
/** Farben der Einspeiseklemmen am Controller (Abbildung im Handbuch): 24 V und «+» rot, 0 V und «-» blau, Erde gelb. */
const RED = '#d8352a', BLUE = '#2f6fd0', YELLOW = '#d6c92a', ORANGE = '#f0902a';
const TINTS: Record<string, string> = { '24 V': RED, '+': RED, '0 V': BLUE, '-': BLUE, '−': BLUE, Erde: YELLOW };
const HEIGHT = 10_000, MODULE = 1250, THIN = 18, JACK = 1000, COLUMN = 1150;

/** Kurzform wie auf dem Schild am Modul: `S` für Schirm, `M` für Masse, `S1+` für die Fühlerleitung; `H` für HART ist eigen. */
const tile = (label: string) => label.replace(/^Schirm/, 'S').replace(/^Masse$/, 'M').replace(/^([+-])Sense AO (\d)$/, 'S$2$1').replace(/^([+-]?)HART (\d) ?/, '$1H$2');

/**
 * Vereinfachte Front eines anreihbaren Moduls, selbst gezeichnet: 100 mm hoch, Breite auf das Raster gerundet, damit
 * Module bündig aneinanderstossen. Einfügepunkt oben links, keine Anschlüsse; das WAGO-Logo tragen nur Controller und Koppler.
 */
export function wagoFront(meta: Pick<SymbolDef, 'id' | 'name' | 'category' | 'letter' | 'source'>, spec: FrontSpec): SymbolDef {
  let stepped = false, branded = false, laidOut = false, tinted = false;
  const width = Math.max(MODULE, Math.round((spec.width * 100) / GRID) * GRID);
  const geometry: Shape[] = [];
  const rect = (x: number, y: number, w: number, h: number, stroke?: number) => {
    const [x1, y1, x2, y2] = [x, y, x + w, y + h].map(Math.round) as [number, number, number, number];
    geometry.push({ t: 'line', closed: true, pts: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]], ...(stroke ? { w: stroke } : {}) });
  };
  const circle = (x: number, y: number, r: number) => { geometry.push({ t: 'circle', c: [Math.round(x), Math.round(y)], r }); };
  /** Mittiger Text; die Schrift schrumpft, bis er in `room` passt. */
  const text = (value: string, x: number, y: number, room: number, size: number, color?: string) => {
    if (value) geometry.push({ t: 'text', at: [Math.round(x), Math.round(y)], text: value, size: Math.max(50, Math.min(size, Math.floor(room / textWidth(value, 1)))), anchor: 'middle', ...(color ? { color } : {}) });
  };
  /** Farbfläche wie an den Klemmen des Controllers; die Linie zeichnet `rect` danach. */
  const paint = (x: number, y: number, w: number, h: number, color: string) => { tinted = true; geometry.push({ t: 'line', closed: true, fill: true, color, pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map((p) => p.map(Math.round) as [number, number]) }); };
  rect(0, 0, width, HEIGHT);

  const { controller, clamps } = spec;
  const columns = clamps[0]?.length ?? 0, colored = !!controller && /^750-8/.test(spec.type);
  // Die Einspeisung eines Controllers ist ein Klemmenmodul am rechten Rand; eine einzelne Zeile (ECO) sitzt im Gehäuse.
  const strip = controller ? (clamps.length > 1 ? MODULE : 0) : width;
  const left = width - strip;
  if (strip) {
    if (controller) rect(left, 0, strip, HEIGHT, THIN);
    const units = Math.round(strip / MODULE);
    for (let i = 0; i < units; i++) {
      const x = left + i * MODULE;
      if (i) geometry.push({ t: 'line', w: THIN, pts: [[x, 0], [x, HEIGHT - 500]] });
      rect(x + 100, 150, MODULE - 200, 500, THIN);
      if (colored) { paint(x + 100, 150, MODULE - 200, 500, ORANGE); }
      rect(x + 225, 850, MODULE - 450, 900, THIN);
      for (let r = 0; r < 4; r++) for (const dx of [425, 825]) circle(x + dx, 980 + r * 215, 60);
    }
    const dense = clamps.length > 4, top = spec.low ? 7900 : 2000;
    const pitch = spec.low ? 1500 : 7500 / Math.max(clamps.length, 1), cell = strip / Math.max(columns, 1);
    const field = pitch * (dense ? 0.4 : 0.28), radius = dense ? 170 : 260;
    clamps.forEach((row, i) => row.forEach((clamp, c) => {
      const x = left + c * cell, y = top + i * pitch, mid = x + cell / 2, cy = y + pitch * 0.7;
      const tint = colored ? TINTS[clamp.label] : undefined;
      if (tint) paint(x + 50, y, cell - 100, field, tint);
      rect(x + 50, y, cell - 100, field, THIN);
      text(tile(clamp.label), mid, y + field / 2 + 70, cell - 160, dense ? 170 : 200, tint && tint !== YELLOW ? '#ffffff' : undefined);
      circle(mid, cy, radius);
      text(clamp.number, mid, cy + 60, 2 * radius - 60, 160);
    }));
    if (!columns && !spec.plug) for (let i = 0; i < 4; i++) rect(left + 100, 2000 + i * 1875, strip - 200, 1500, THIN);
  }
  if (spec.plug) {
    rect(225, 2100, width - 450, 5400);
    for (let i = 0; i < 10; i++) for (const dx of [500, 750]) circle(dx, 2450 + i * 520, 50);
  }
  if (controller) {
    const { plugs, jacks, upper = [] } = controller;
    plugs.forEach((name, i) => {
      const x = 200 + i * COLUMN, mid = x + 500;
      text(name, mid, 800, JACK, 200);
      rect(x + 100, 900, 800, 2600, THIN);
      circle(mid, 1100, 110);
      circle(mid, 3300, 110);
      for (let k = 0; k < 5; k++) circle(mid - 100, 1600 + k * 300, 45);
      for (let k = 0; k < 4; k++) circle(mid + 100, 1750 + k * 300, 45);
    });
    // Buchsen liegen unter dem letzten Stecker, mit oberen Buchsen in eigener Spalte.
    const at = Math.min(200, Math.max(50, (left || width) - JACK - 50)) + Math.max(0, plugs.length - (upper.length ? 0 : 1)) * COLUMN;
    const jack = (name: string, y: number) => { rect(at, y, JACK, JACK, THIN); rect(at + 200, y + 150, 600, 500, THIN); text(name, at + 500, y + 900, 900, 180); };
    upper.forEach((name, i) => jack(name, 900 + i * COLUMN));
    jacks.forEach((name, i) => jack(name, 7100 + i * COLUMN));
    if (!strip) (clamps[0] ?? []).forEach((c, i) => { rect(at, 5000 + i * 600, JACK, 500, THIN); text(`${c.number} ${c.label}`, at + 500, 5000 + i * 600 + 320, 900, 180); });
    // Typ, Anzeigen, Kartenschacht und Schalter im übrigen Feld.
    const from = at + JACK + 200, room = left - from;
    if (room >= 1200) {
      // Stecker und Buchsen sitzen in einem eigenen Streifen, der gegenüber der übrigen Front zurückliegt (Handbuch
      // 750-8202, Abbildung «Ansicht»): Seine Kante ist eine senkrechte Linie über die ganze Höhe (Auftraggeber, 15.12.2026).
      if (spec.step) { geometry.push({ t: 'line', w: THIN, pts: [[from - 100, 0], [from - 100, HEIGHT]] }); stepped = true; }
      const step = from - 100, wide = left - step;
      if (wide >= 4500) {
        laidOut = true;
        // Breite Front (PFC200): Anordnung nach der Abbildung im Handbuch des 750-8212 (Auftraggeber, 15.12.2026).
        const tint = (x: number, y: number, w: number, h: number, color: string) => geometry.push({ t: 'line', closed: true, fill: true, color, pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] });
        const label = (value: string, x: number, y: number, anchor: 'start' | 'middle' | 'end', size = 230, vertical = false) => geometry.push({ t: 'text', at: [Math.round(x), Math.round(y)], text: value, size, anchor, ...(vertical ? { vertical } : {}) });
        rect(step + 100, 450, wide - 200, 600, THIN);
        // Zwei Spalten Leuchtdioden (zweifarbig), links U6 bis U1, rechts die Betriebsanzeigen.
        ['U6', 'U5', 'U4', 'U3', 'U2', 'U1'].forEach((name, i) => {
          const y = 1130 + i * 490;
          label(name, step + 1000, y + 235, 'end');
          rect(step + 1160, y, 340, 300, THIN); tint(step + 1160, y, 170, 300, '#2e9e44'); tint(step + 1330, y, 170, 300, '#d02a20');
        });
        ['SYS', 'RUN', 'I/O', 'MS', 'NS', 'BT'].forEach((name, i) => {
          const y = 1130 + i * 490;
          rect(step + 1840, y, 340, 300, THIN); tint(step + 1840, y, 170, 300, '#2e9e44'); tint(step + 2010, y, 170, 300, '#d02a20');
          label(name, step + 2300, y + 235, 'start');
        });
        label('RST', left - 1250, 1380, 'middle'); tint(left - 800, 1150, 360, 290, '#3b4ec8'); rect(left - 800, 1150, 360, 290, THIN);
        // Kartenschacht mit Pfeil und Beschriftung, darunter die Servicebuchse.
        tint(left - 1350, 4120, 620, 3300, '#5a5a5a'); rect(left - 1350, 4120, 620, 3300, THIN);
        label('SD', left - 540, 4450, 'middle');
        geometry.push({ t: 'line', closed: true, fill: true, pts: [[left - 1040, 7540], [left - 900, 7800], [left - 1180, 7800]] });
        rect(left - 1540, 7720, 1200, 1600, THIN);
        // Betriebsartenschalter mit Beschriftung.
        rect(step + 1200, 7720, 560, 1600, THIN);
        for (let k = 0; k < 6; k++) geometry.push({ t: 'line', w: THIN, pts: [[step + 1330, 7950 + k * 190], [step + 1630, 7950 + k * 190]] });
        ['RUN', 'STOP', 'RESET'].forEach((name, i) => label(name, step + 1120, 8200 + i * 290, 'end', 170));
        label(spec.type, step + 1480, 6150, 'middle', 250, true);
      } else {
        rect(from, 150, room - 100, 500, THIN);
        for (let k = 0; k < 6; k++) rect(from + 150, 1000 + k * 350, 200, 160, THIN);
        rect(left - 600, 4200, 350, 2800, THIN);
        rect(from + 150, 7700, 350, 1200, THIN);
        text(spec.type, from + room / 2, 9600, room - 200, 260);
      }
      // WAGO-Logo wie in der QElectroTech-Vorlage, wo Platz zwischen Anzeigen und Schalter bleibt (ausdrücklich verlangt, 15.12.2026).
      if (wide >= 4500) { geometry.push(...wagoLogo([step + 350, 5100])); branded = true; }
      else if (room - 150 - WAGO_LOGO_SIZE.w >= 750) { geometry.push(...wagoLogo([from + 150, 4300])); branded = true; }
    } else text(spec.type, width / 2, 9830, width - 150, 200);
  } else text(spec.type, width / 2, 9830, width - 150, 200);

  return {
    format: 1, ...meta, version: tinted ? 5 : laidOut ? 4 : branded ? 3 : stepped ? 2 : 1, geometry, pins: [], pinLabels: 'none', tagAt: { at: [Math.round(width / 2), -150], anchor: 'middle' },
    license: 'proprietär', author: 'Voltaro', review: 'unverified',
  };
}
