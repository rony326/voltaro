/**
 * Durchgehende Pole: Anschlüsse eines eingebauten Symbols, die denselben Leiter weiterführen. Nur für die Darstellung
 * (Farbe, Kürzel, Linienart); Netzliste, Prüfungen, Klemmenplan und Listen kennen sie nicht.
 */
import type { Id } from './ids';
import { pinSlot, type PageModel } from './page';
import { keyFunction } from './symbols';

const THREE: readonly [string, string][] = [['1', '2'], ['3', '4'], ['5', '6']];
const ONE: readonly [string, string][] = [['1', '2']];

/** Nach Kennung der Grundbibliothek ohne Version. Hersteller- und importierte Symbole führen nichts durch. */
const POLES: Record<string, readonly [string, string][]> = {
  'basis:ls-1p': ONE,
  'basis:ls-3p': THREE,
  'basis:ls-1p-nt': [...ONE, ['N', 'N2']],
  'basis:ls-3p-nt': [...THREE, ['N', 'N2']],
  'basis:ls-3x1p': THREE,
  'basis:fi-2p': [...ONE, ['N', 'N2']],
  'basis:fils-4p': [...THREE, ['N', 'N2']],
  'basis:fi-4p': [...THREE, ['N', 'N2']],
  'basis:fils-2p': [['1', '2'], ['N', 'N2']],
  'basis:sicherung': ONE,
  'basis:sicherung-3p': THREE,
  'basis:motorschutz-3p': THREE,
  'basis:ueberlastrelais-3p': THREE,
  'basis:hauptkontakte-3p': THREE,
  'basis:hauptschalter-3p': THREE,
  'basis:klemme': ONE,
  'basis:klemmenkasten': ONE,
  'basis:steckverbinder': ONE,
  'basis:rj45': ONE,
};

/** Polpaare eines Symbols nach seinem Schlüssel (`basis:ls-1p@1`); ohne Version keine. */
export function passThrough(symbolKey: string): readonly [string, string][] {
  const at = symbolKey.indexOf('@');
  if (at < 0) return [];
  const id = symbolKey.slice(0, at);
  return Object.hasOwn(POLES, id) ? POLES[id]! : [];
}

/** Vereinigungsmenge mit Pfadverkürzung, damit lange Ketten nicht quadratisch werden. */
function unionFind() {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let root = k;
    while (parent.has(root)) root = parent.get(root)!;
    for (let x = k; x !== root;) { const next = parent.get(x)!; parent.set(x, root); x = next; }
    return root;
  };
  const union = (a: string, b: string) => { const [x, y] = [find(a), find(b)]; if (x !== y) parent.set(x, y); };
  return { find, union };
}

/**
 * Potenzial je Leitung für die Darstellung. Eine Leitung mit eigenem Potenzial (`netPotentials`: Netz über
 * Verbindungspunkte bis zum nächsten Gerät, aus Schienen oder von Hand) behält es; ein Netz mit mehreren bleibt ohne.
 * Diese Netze sind Quelle und Grenze. Netze ohne eigenes Potenzial, die über Polpaare durchgehender Pole
 * zusammenhängen, bilden eine Gruppe; sie erhält das Potenzial, wenn genau eines aus den angrenzenden Quellen sie
 * erreicht (ein widersprüchliches Quellnetz bringt alle seine mit). Darstellungen derselben Klemme teilen ihre Pole.
 * Unabhängig von der Reihenfolge; ein Durchlauf über die Leitungen der Seite.
 */
export function displayPotentials(model: PageModel): Map<Id, Id> {
  // Netze wie in `netPotentials`.
  const nets = unionFind();
  for (const c of model.connections.values()) for (const e of [c.a, c.b]) if ('junction' in e) nets.union(`c:${c.id}`, `j:${e.junction}`);
  const own = new Map<string, Set<Id>>();
  const mark = (key: string, potential: Id) => { const root = nets.find(key); const set = own.get(root); if (set) set.add(potential); else own.set(root, new Set([potential])); };
  for (const j of model.junctions.values()) { const rail = j.railId ? model.rails.get(j.railId) : undefined; if (rail) mark(`j:${j.id}`, rail.potentialId); }
  for (const c of model.connections.values()) if (c.potentialId) mark(`c:${c.id}`, c.potentialId);
  // Das Potenzial einer Abbruchstelle gilt für das Netz, das an ihrem Anschluss endet, wie eines von Hand an der Leitung.
  for (const c of model.connections.values()) for (const e of [c.a, c.b]) {
    if (!('placement' in e)) continue;
    const placement = model.placements.get(e.placement);
    if (placement?.potentialId && keyFunction(placement.symbol) === 'link') mark(`c:${c.id}`, placement.potentialId);
  }

  // Netze ohne eigenes Potenzial über Polpaare zu Gruppen; Quellnetze an einem Polpaar merken.
  const groups = unionFind();
  const sources = new Map<string, Set<Id>>();
  for (const c of model.connections.values()) {
    const net = nets.find(`c:${c.id}`);
    const potentials = own.get(net);
    for (const e of [c.a, c.b]) {
      if (!('placement' in e)) continue;
      const placement = model.placements.get(e.placement);
      const pair = placement && passThrough(placement.symbol).find(([x, y]) => x === e.pin || y === e.pin);
      if (!pair) continue;
      const key = `p:${pinSlot(model, placement.id, pair[0])}`;
      if (!potentials) { groups.union(`n:${net}`, key); continue; }
      const list = sources.get(key);
      if (list) for (const p of potentials) list.add(p); else sources.set(key, new Set(potentials));
    }
  }
  const reached = new Map<string, Set<Id>>();
  for (const [key, potentials] of sources) {
    const root = groups.find(key);
    const set = reached.get(root);
    if (set) for (const p of potentials) set.add(p); else reached.set(root, new Set(potentials));
  }

  const result = new Map<Id, Id>();
  for (const c of model.connections.values()) {
    const net = nets.find(`c:${c.id}`);
    const set = own.get(net) ?? reached.get(groups.find(`n:${net}`));
    if (set?.size === 1) result.set(c.id, [...set][0]!);
  }
  return result;
}
