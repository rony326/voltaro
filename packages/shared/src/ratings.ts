import type { Project } from './refs';
import { T } from './texts';

/** Kenndaten-Vorschläge je Symbolkennung ohne Version. Normwerte der Schmelzsicherungen aus dem Gedächtnis, ungeprüft (PLAN §13). */
const breaker = ['B', 'C'].flatMap((curve) => [6, 10, 13, 16, 20, 25, 32, 40].map((a) => `${curve}${a}`)).concat(['D16', 'K16']);
const rcd = ['25 A / 30 mA', '40 A / 30 mA', '63 A / 30 mA', '40 A / 300 mA', '63 A / 300 mA'].flatMap((base) => ['A', 'F', 'B'].map((t) => `${base} / Typ ${t}`));
const rcbo = ['B10', 'B13', 'B16', 'C10', 'C13', 'C16'].map((c) => `${c} / 30 mA / Typ A`);
const FORMS: { name: string; amps: number[]; nh: boolean }[] = [
  { name: 'Diazed DI', amps: [2, 4, 6, 10, 16, 20, 25], nh: false },
  { name: 'Diazed DII', amps: [2, 4, 6, 10, 16, 20, 25], nh: false },
  { name: 'Diazed DIII', amps: [35, 50, 63], nh: false },
  { name: 'Diazed DIV', amps: [80, 100], nh: false },
  { name: 'Neozed D01', amps: [2, 4, 6, 10, 13, 16], nh: false },
  { name: 'Neozed D02', amps: [20, 25, 35, 50, 63], nh: false },
  { name: 'Neozed D03', amps: [80, 100], nh: false },
  { name: 'NH00', amps: [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160], nh: true },
  { name: 'NH0', amps: [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160], nh: true },
  { name: 'NH1', amps: [80, 100, 125, 160, 200, 224, 250], nh: true },
  { name: 'NH2', amps: [125, 160, 200, 224, 250, 315, 355, 400], nh: true },
  { name: 'NH3', amps: [315, 400, 500, 630], nh: true },
];
const fuses = FORMS.flatMap((f) => (f.nh ? ['gG', 'aM'] : ['gG']).flatMap((cls) => f.amps.map((a) => `${f.name} ${cls} ${a} A`)));

const STANDARD: Record<string, string[]> = {
  'basis:ls-1p': breaker, 'basis:ls-3p': breaker, 'basis:ls-1p-nt': breaker, 'basis:ls-3p-nt': breaker, 'basis:ls-3x1p': breaker,
  'basis:fi-2p': rcd, 'basis:fi-4p': rcd, 'basis:fils-2p': rcbo, 'basis:fils-4p': rcbo, 'basis:sicherung': fuses, 'basis:sicherung-3p': fuses,
};
const baseId = (symbolKey: string) => symbolKey.split('@')[0]!;

const COMMON_BREAKER = ['B10', 'B13', 'B16', 'C10', 'C13', 'C16', 'D16'];
const COMMON_RCD = ['25 A / 30 mA / Typ A', '40 A / 30 mA / Typ A', '63 A / 30 mA / Typ A', '40 A / 300 mA / Typ A'];
const COMMON_RCBO = ['B13 / 30 mA / Typ A', 'B16 / 30 mA / Typ A', 'C13 / 30 mA / Typ A', 'C16 / 30 mA / Typ A'];
const COMMON_FUSE = ['Neozed D01 gG 10 A', 'Neozed D01 gG 13 A', 'Neozed D01 gG 16 A', 'Neozed D02 gG 20 A', 'Neozed D02 gG 25 A'];
/** Kurze Liste gängiger Werte je Symbolart (alle auch in `STANDARD`). */
export const COMMON: Record<string, string[]> = {
  'basis:ls-1p': COMMON_BREAKER, 'basis:ls-3p': COMMON_BREAKER, 'basis:ls-1p-nt': COMMON_BREAKER, 'basis:ls-3p-nt': COMMON_BREAKER, 'basis:ls-3x1p': COMMON_BREAKER,
  'basis:fi-2p': COMMON_RCD, 'basis:fi-4p': COMMON_RCD, 'basis:fils-2p': COMMON_RCBO, 'basis:fils-4p': COMMON_RCBO, 'basis:sicherung': COMMON_FUSE, 'basis:sicherung-3p': COMMON_FUSE,
};

/** Knopfwerte des Schnellfensters: im Projekt verwendete Werte zuerst, dann die gängigen der Symbolart. Ohne Vorschläge leer. */
export function quickRatings(symbolKey: string, used: string[]): string[] {
  const common = COMMON[baseId(symbolKey)];
  if (!common) return [];
  return [...new Set([...used.filter(Boolean), ...common])];
}

/** Standardwerte der Symbolart, danach die verwendeten Werte (ohne Doppelte). Für Symbole ohne Vorschläge leer. */
export function ratingSuggestions(symbolKey: string, used: Iterable<string> = []): string[] {
  const standard = STANDARD[baseId(symbolKey)];
  if (!standard) return [];
  const seen = new Set(standard);
  const extra: string[] = [];
  for (const v of used) if (v && !seen.has(v)) { seen.add(v); extra.push(v); }
  return [...standard, ...extra];
}

/** Im Projekt eingetragene Kenndaten der Betriebsmittel dieser Symbolart (Darstellung des Betriebsmittels). */
export function usedRatings(project: Project, symbolKey: string): string[] {
  const base = baseId(symbolKey);
  const values = new Set<string>();
  for (const [deviceId, list] of project.byDevice) {
    const device = project.devices.get(deviceId);
    const value = device && !device.deleted ? device.data?.rating?.value : '';
    if (value && list[0] && baseId(list[0].placement.s) === base) values.add(value);
  }
  return [...values].sort((a, b) => a.localeCompare(b, 'de-CH', { numeric: true }));
}

/** Aufteilung eines Vorschlagswerts in seine Teile und die Umkehrung, je Symbolart. Die Werte selbst stehen nur in `STANDARD`. */
interface Splitter { labels: string[]; split: (value: string) => string[] | null; join: (picks: string[]) => string }
const N = T.ratingStepNames;
const FUSE = /^(.+) (gG|aM) (\d+) A$/;
const SPLITTERS: Record<string, Splitter> = (() => {
  const ls: Splitter = { labels: [N.curve, N.amps], split: (v) => { const m = /^([A-Z])(\d+)$/.exec(v); return m ? [m[1]!, m[2]!] : null; }, join: (p) => `${p[0]}${p[1]}` };
  const fuse: Splitter = { labels: [N.form, N.fuseClass, N.amps], split: (v) => { const m = FUSE.exec(v); return m ? [m[1]!, m[2]!, m[3]!] : null; }, join: (p) => `${p[0]} ${p[1]} ${p[2]} A` };
  return {
    'basis:ls-1p': ls, 'basis:ls-3p': ls, 'basis:sicherung': fuse, 'basis:sicherung-3p': fuse,
    'basis:fi-4p': { labels: [N.rated, N.residual, N.rcdType], split: (v) => { const m = /^(.+) \/ (.+) \/ Typ (.+)$/.exec(v); return m ? [m[1]!, m[2]!, m[3]!] : null; }, join: (p) => `${p[0]} / ${p[1]} / Typ ${p[2]}` },
    'basis:fils-2p': { labels: [N.curve, N.amps], split: (v) => { const m = /^([A-Z])(\d+) \/ 30 mA \/ Typ A$/.exec(v); return m ? [m[1]!, m[2]!] : null; }, join: (p) => `${p[0]}${p[1]} / 30 mA / Typ A` },
  };
})();
const parts = (symbolKey: string): { splitter: Splitter; rows: string[][] } | null => {
  const splitter = SPLITTERS[baseId(symbolKey)];
  if (!splitter) return null;
  return { splitter, rows: (STANDARD[baseId(symbolKey)] ?? []).map((v) => splitter.split(v)).filter((r): r is string[] => !!r) };
};

/** Die Schritte, in denen sich die Kenndaten wählen lassen (alle Werte je Schritt), oder null ohne Schritte. */
export function ratingSteps(symbolKey: string): { label: string; options: string[] }[] | null {
  const p = parts(symbolKey);
  if (!p) return null;
  return p.splitter.labels.map((label, i) => ({ label, options: [...new Set(p.rows.map((r) => r[i]!))] }));
}

/** Die zu den bisherigen Wahlen passenden Werte des nächsten Schritts (nur Vorschlagswerte); null, wenn alle Schritte gewählt sind oder es keine gibt. */
export function ratingStepOptions(symbolKey: string, picks: string[]): string[] | null {
  const p = parts(symbolKey);
  if (!p || picks.length >= p.splitter.labels.length) return null;
  return [...new Set(p.rows.filter((r) => picks.every((x, i) => r[i] === x)).map((r) => r[picks.length]!))];
}

/** Der Kenndatenwert zu einer vollständigen Wahl; bei unvollständiger Wahl oder fremden Symbolen leer. */
export function composeRating(symbolKey: string, picks: string[]): string {
  const p = parts(symbolKey);
  return p && picks.length === p.splitter.labels.length ? p.splitter.join(picks) : '';
}
