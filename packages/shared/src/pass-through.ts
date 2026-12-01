/**
 * Durchgehende Pole: Anschlüsse eines eingebauten Symbols, die denselben Leiter weiterführen. Nur für die Darstellung
 * (Farbe, Kürzel, Linienart); Netzliste, Prüfungen, Klemmenplan und Listen kennen sie nicht.
 */
import type { Id } from './ids';
import { pinSlot, type PageModel } from './page';

const THREE: readonly [string, string][] = [['1', '2'], ['3', '4'], ['5', '6']];
const ONE: readonly [string, string][] = [['1', '2']];

/** Nach Kennung der Grundbibliothek ohne Version. Hersteller- und importierte Symbole führen nichts durch. */
const POLES: Record<string, readonly [string, string][]> = {
  'basis:ls-1p': ONE,
  'basis:ls-3p': THREE,
  'basis:fi-4p': [...THREE, ['N', 'N2']],
  'basis:fils-2p': [['1', '2'], ['N', 'N2']],
  'basis:sicherung': ONE,
  'basis:sicherung-3p': THREE,
  'basis:motorschutz-3p': THREE,
  'basis:ueberlastrelais-3p': THREE,
  'basis:hauptkontakte-3p': THREE,
  'basis:hauptschalter-3p': THREE,
  'basis:klemme': ONE,
  'basis:steckverbinder': ONE,
};

/** Polpaare eines Symbols nach seinem Schlüssel (`basis:ls-1p@1`); ohne Version keine. */
export function passThrough(symbolKey: string): readonly [string, string][] {
  const at = symbolKey.indexOf('@');
  if (at < 0) return [];
  const id = symbolKey.slice(0, at);
  return Object.hasOwn(POLES, id) ? POLES[id]! : [];
}

/**
 * Potenzial je Leitung für die Darstellung: wie `netPotentials` (Leitungen über Verbindungspunkte bis zum nächsten
 * Gerät), zusätzlich über die Polpaare durchgehender Pole verbunden. Darstellungen derselben Klemme teilen ihre Pole.
 * Nur Gruppen mit genau einem Potenzial erscheinen. Läuft einmal über die Leitungen der Seite.
 */
export function displayPotentials(model: PageModel): Map<Id, Id> {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let root = k;
    while (parent.has(root)) root = parent.get(root)!;
    // Pfad verkürzen, damit lange Ketten nicht quadratisch werden.
    for (let x = k; x !== root;) { const next = parent.get(x)!; parent.set(x, root); x = next; }
    return root;
  };
  const union = (a: string, b: string) => { const [x, y] = [find(a), find(b)]; if (x !== y) parent.set(x, y); };
  for (const c of model.connections.values()) {
    for (const e of [c.a, c.b]) {
      if ('junction' in e) { union(`c:${c.id}`, `j:${e.junction}`); continue; }
      const placement = model.placements.get(e.placement);
      if (!placement) continue;
      const pair = passThrough(placement.symbol).find(([x, y]) => x === e.pin || y === e.pin);
      if (pair) union(`c:${c.id}`, `p:${pinSlot(model, placement.id, pair[0])}`);
    }
  }
  const found = new Map<string, Set<Id>>();
  const mark = (key: string, potential: Id) => { const root = find(key); const set = found.get(root); if (set) set.add(potential); else found.set(root, new Set([potential])); };
  for (const j of model.junctions.values()) { const rail = j.railId ? model.rails.get(j.railId) : undefined; if (rail) mark(`j:${j.id}`, rail.potentialId); }
  for (const c of model.connections.values()) if (c.potentialId) mark(`c:${c.id}`, c.potentialId);
  const result = new Map<Id, Id>();
  for (const c of model.connections.values()) {
    const set = found.get(find(`c:${c.id}`));
    if (set?.size === 1) result.set(c.id, [...set][0]!);
  }
  return result;
}
