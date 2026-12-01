/** Projektbaum nach Standort: Gebäude → Gebäudeteil → Raum, abgeleitet aus den Angaben der Schränke. */
import { SITE_FIELDS, type SiteField } from './entities';
import { byOrder, type Location, type ProjectIndex } from './index-doc';
import { T } from './texts';

export interface SiteNode { name: string; children: SiteNode[]; locations: Location[] }

const collator = new Intl.Collator('de-CH', { numeric: true });
interface Branch extends SiteNode { level: number; children: Branch[]; byKey: Map<string, Branch> }
const branch = (name: string, level: number): Branch => ({ name, level, children: [], locations: [], byKey: new Map() });

/** Vorhandene Werte eines Standortfelds, als Vorschläge bei der Eingabe. */
export function siteSuggestions(index: ProjectIndex, field: SiteField): string[] {
  const values = [...index.locations.values()].flatMap((l) => (l.deleted ? [] : [l[field].value.trim()]));
  return [...new Set(values.filter(Boolean))].sort(collator.compare);
}

/**
 * Die Wurzel ist namenlos. Fehlende Ebenen werden übersprungen; gleich benannte Angaben verschiedener Ebenen bleiben
 * getrennt. Schränke ganz ohne Angaben stehen im letzten Knoten «Ohne Standort». Schränke ohne lebende Anlage fehlen:
 * Sie führt der Baum unter «Ohne Zuordnung».
 */
export function siteTree(index: ProjectIndex): SiteNode {
  const root = branch('', -1);
  const unplaced: Location[] = [];
  const plantTag = (l: Location) => index.plants.get(l.plantId)?.tag.value ?? '';
  const byTag = (a: Location, b: Location) =>
    collator.compare(a.tag.value, b.tag.value) || collator.compare(plantTag(a), plantTag(b)) || byOrder(a, b);

  for (const location of index.locations.values()) {
    const plant = index.plants.get(location.plantId);
    if (location.deleted || !plant || plant.deleted) continue;
    let node = root;
    SITE_FIELDS.forEach((field, level) => {
      const name = location[field].value.trim();
      if (!name) return;
      const key = `${level}:${name}`;
      let child = node.byKey.get(key);
      if (!child) { child = branch(name, level); node.byKey.set(key, child); node.children.push(child); }
      node = child;
    });
    (node === root ? unplaced : node.locations).push(location);
  }

  const finish = (node: Branch): SiteNode => ({
    name: node.name,
    children: node.children.sort((a, b) => collator.compare(a.name, b.name) || a.level - b.level).map(finish),
    locations: node.locations.sort(byTag),
  });
  const result = finish(root);
  if (unplaced.length) result.children.push({ name: T.noSite, children: [], locations: unplaced.sort(byTag) });
  return result;
}
