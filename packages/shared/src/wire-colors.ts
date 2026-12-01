/**
 * Farbtabelle des Projekts: Kürzel, Farbe, zweite Farbe, Nutzung. Potenziale und Leitungen verweisen über `colorId`
 * darauf. Gelöschtes bleibt verwiesen und wird gemeldet, nicht bereinigt.
 */
import * as Y from 'yjs';
import { appendOrder, moveEntity, run, type AppliedCommand, type CommandContext, type CreateResult, type Recorder } from './commands';
import { COLOR_PATTERN, KINDS } from './entities';
import type { Id } from './ids';
import { byOrder, initIndexDoc, readIndex, type Potential, type ProjectIndex, type WireColor } from './index-doc';
import { resolveMv } from './mv';
import type { PageModel } from './page';
import { displayPotentials } from './pass-through';
import { COLOR_USAGE, T } from './texts';

export interface WireColorEntry { code: string; color: string; color2: string | null; usage: string }

/** Vorlage laut Entwurf; die Nutzung ist gegen keine Norm geprüft (PLAN F-08). */
export const WIRE_COLOR_TEMPLATE: readonly WireColorEntry[] = ([
  ['BR', '#8b4513', null],
  ['SW', '#000000', null],
  ['GR', '#808080', null],
  ['HBL', '#3d9be9', null],
  ['GNGE', '#2e9e3f', '#f2d500'],
  ['RT', '#d32f2f', null],
  ['DBL', '#0d2f81', null],
  ['WS-DBL', '#ffffff', '#0d2f81'],
  ['WS-RT', '#ffffff', '#d32f2f'],
  ['OR', '#ef6c00', null],
  ['WS', '#ffffff', null],
  ['VI', '#7b1fa2', null],
] as const).map(([code, color, color2]) => ({ code, color, color2, usage: COLOR_USAGE[code] }));

/** Welcher Eintrag der Vorlage zu einem Potenzial dieses Namens gehört. */
export const TEMPLATE_BY_POTENTIAL: Record<'L1' | 'L2' | 'L3' | 'N' | 'PE', string> = { L1: 'BR', L2: 'SW', L3: 'GR', N: 'HBL', PE: 'GNGE' };

export const MAX_COLOR_CODE = 20;

/** Abgelehnte Eingabe zur Farbtabelle; die Oberfläche zeigt den Text. */
export class WireColorError extends Error {}

/** Lebende Einträge in ihrer Reihenfolge. */
export const sortedWireColors = (index: ProjectIndex): WireColor[] => [...index.wireColors.values()].filter((c) => !c.deleted).sort(byOrder);

const templateCode = (potentialName: string): string | undefined =>
  Object.hasOwn(TEMPLATE_BY_POTENTIAL, potentialName) ? TEMPLATE_BY_POTENTIAL[potentialName as keyof typeof TEMPLATE_BY_POTENTIAL] : undefined;

/** Eintrag für ein neues Potenzial dieses Namens, falls die Tabelle das passende Kürzel führt. */
export function templateColorId(index: ProjectIndex, potentialName: string): Id | undefined {
  const code = templateCode(potentialName);
  return code === undefined ? undefined : sortedWireColors(index).find((c) => c.code.value === code)?.id;
}

/** Geprüfte Angaben; nur die genannten Felder. Alles wird geprüft, bevor etwas geschrieben wird. */
function checked(input: Partial<WireColorEntry>): Partial<WireColorEntry> {
  const { code, color, color2, usage } = input;
  const result: Partial<WireColorEntry> = {};
  const fail = (what: string) => new WireColorError(T.colorInvalid(what));
  if (code !== undefined) {
    result.code = code.trim();
    if (!result.code || result.code.length > MAX_COLOR_CODE) throw fail(T.colorCodeRule(MAX_COLOR_CODE));
  }
  if (color !== undefined) {
    if (!COLOR_PATTERN.test(color)) throw fail(T.colorValueRule);
    result.color = color;
  }
  if (color2 !== undefined) {
    if (color2 !== null && !COLOR_PATTERN.test(color2)) throw fail(T.color2ValueRule);
    result.color2 = color2;
  }
  if (usage !== undefined) {
    if (!KINDS.wireColors.plain.shape.usage.safeParse(usage).success) throw fail(T.colorUsageRule);
    result.usage = usage;
  }
  return result;
}

/** Vorhandener Eintrag, auch ein gelöschter. */
function existing(indexDoc: Y.Doc, id: Id): WireColor {
  const found = readIndex(indexDoc).wireColors.get(id);
  if (!found) throw new Error(`Unbekanntes Objekt wireColors/${id}`);
  return found;
}

export function createWireColor(
  indexDoc: Y.Doc, ctx: CommandContext, entry: Pick<WireColorEntry, 'code' | 'color'> & Partial<WireColorEntry>,
): CreateResult {
  const { code, color, color2, usage } = checked({ ...entry, color2: entry.color2 ?? null, usage: entry.usage ?? '' });
  let id = '';
  const applied = run(indexDoc, ctx, 'Farbe anlegen', (r) => {
    const order = appendOrder([...readIndex(indexDoc).wireColors.values()]);
    id = r.create('wireColors', { order, color, color2, usage }, { code: code! });
  });
  return { id, applied };
}

export function updateWireColor(indexDoc: Y.Doc, ctx: CommandContext, id: Id, patch: Partial<WireColorEntry>): AppliedCommand {
  if (existing(indexDoc, id).deleted) throw new WireColorError(T.colorGone);
  const { code, ...plain } = checked(patch);
  return run(indexDoc, ctx, 'Farbe ändern', (r) => {
    if (code !== undefined) setCode(r, id, code);
    for (const [field, value] of Object.entries(plain)) r.plain('wireColors', id, field, value);
  });
}

/** Setzt das Kürzel von Hand; löst damit auch einen Konflikt auf. */
function setCode(r: Recorder, id: Id, code: string): void {
  const current = resolveMv(r.entity('wireColors', id).get('code'));
  if (!current.conflict && current.value === code && current.mode === 'manual') return;
  r.mv('wireColors', id, 'code', r.entry(code, 'manual'));
}

/** Vor den Eintrag `before`, mit `null` ans Ende. */
export function moveWireColor(indexDoc: Y.Doc, ctx: CommandContext, id: Id, before: Id | null): AppliedCommand {
  existing(indexDoc, id);
  return moveEntity(indexDoc, ctx, 'wireColors', id, before ? { beforeId: before } : {});
}

/** Löscht weich. Verweise bleiben stehen. */
export function deleteWireColor(indexDoc: Y.Doc, ctx: CommandContext, id: Id): AppliedCommand {
  const { deleted } = existing(indexDoc, id);
  return run(indexDoc, ctx, 'Farbe löschen', (r) => { if (!deleted) r.plain('wireColors', id, 'deletedAt', ctx.now()); });
}

/**
 * «Standardtabelle übernehmen»: legt die fehlenden Kürzel der Vorlage an und gibt Potenzialen L1, L2, L3, N und PE
 * ohne jede Farbe den passenden Eintrag. Vorhandenes bleibt; ein Rückgängig-Schritt.
 */
export function applyColorTemplate(indexDoc: Y.Doc, ctx: CommandContext): AppliedCommand {
  return run(indexDoc, ctx, 'Standardtabelle übernehmen', (r) => {
    const index = readIndex(indexDoc);
    const known = new Set(sortedWireColors(index).map((c) => c.code.value));
    const siblings = [...index.wireColors.values()].map(({ id, order }) => ({ id, order }));
    for (const { code, color, color2, usage } of WIRE_COLOR_TEMPLATE) {
      if (known.has(code)) continue;
      const order = appendOrder(siblings);
      siblings.push({ id: r.create('wireColors', { order, color, color2, usage }, { code }, 'auto'), order });
    }
    const filled = readIndex(indexDoc);
    for (const p of [...filled.potentials.values()].sort(byOrder)) {
      if (p.deleted || p.colorId || p.color) continue;
      const colorId = templateColorId(filled, p.name.value);
      if (colorId) r.plain('potentials', p.id, 'colorId', colorId);
    }
  });
}

/** Strukturdokument eines neuen Projekts, mit der Vorlage der Farbtabelle. Importe bleiben, wie sie sind. */
export function newProjectIndex(): Y.Doc {
  const doc = new Y.Doc();
  initIndexDoc(doc);
  applyColorTemplate(doc, { userId: 'vorlage', now: Date.now });
  return doc;
}

// ---------------------------------------------------------------- Aussehen

/** Wie eine Leitung oder Schiene erscheint. Ohne `color` schwarz; `code` leer = kein Kürzel. */
export interface WireLook { color?: string; color2?: string; code: string }

/** Weiss bliebe auf dem Blatt unsichtbar und wird hellgrau gezeichnet. */
const WHITE = '#ffffff', WHITE_SHOWN = '#c0c0c0';
const shown = (color: string) => (color === WHITE ? WHITE_SHOWN : color);
const NONE: WireLook = { code: '' };

/** Eintrag der Tabelle; gelöscht oder unbekannt: keine Farbe, kein Kürzel. Eine ungültige Farbe zählt als keine. */
export function entryLook(entry: WireColor | undefined): WireLook {
  if (!entry || entry.deleted) return NONE;
  const code = entry.code.value;
  if (!entry.color) return { code };
  return { color: shown(entry.color), ...(entry.color2 ? { color2: shown(entry.color2) } : {}), code };
}

/** Aussehen eines Potenzials: sein Eintrag, sonst seine freie Farbe. */
export function potentialLook(potential: Potential | undefined, index: Pick<ProjectIndex, 'wireColors'> | undefined): WireLook {
  if (!potential) return NONE;
  if (potential.colorId) return entryLook(index?.wireColors.get(potential.colorId));
  return potential.color ? { color: shown(potential.color), code: '' } : NONE;
}

/**
 * Aussehen je Leitung, nur wo sie Farbe oder Kürzel hat. Rangfolge: Eintrag an der Leitung, freie Linienfarbe,
 * Eintrag am Potenzial, freie Potenzialfarbe. Das Potenzial kommt aus `displayPotentials` (auch durch durchgehende
 * Pole); widersprüchliche Gruppen bleiben schwarz. Das Textfeld Aderfarbe färbt nichts.
 */
export function wireLooks(model: PageModel, index?: Pick<ProjectIndex, 'potentials' | 'wireColors'>): Map<Id, WireLook> {
  const result = new Map<Id, WireLook>();
  const potentials = displayPotentials(model);
  for (const c of model.connections.values()) {
    const potential = potentials.get(c.id);
    const look = c.colorId ? entryLook(index?.wireColors.get(c.colorId))
      : c.lineColor ? { color: shown(c.lineColor), code: '' }
      : potential ? potentialLook(index?.potentials.get(potential), index) : NONE;
    if (look.color || look.code) result.set(c.id, look);
  }
  return result;
}

/** Farbe für Punkte und Schrift: die erste, ausser sie ist Weiss und es gibt eine zweite. */
export const dotColor = (look: WireLook | undefined): string | undefined =>
  look?.color === WHITE_SHOWN && look.color2 ? look.color2 : look?.color;

/** Projekteinstellung «Farbkürzel anzeigen», Vorgabe ein. */
export const readWireCodes = (indexDoc: Y.Doc): boolean => indexDoc.getMap('settings').get('wireCodes') !== false;

export function setWireCodes(indexDoc: Y.Doc, ctx: CommandContext, on: boolean): AppliedCommand {
  return run(indexDoc, ctx, 'Einstellung ändern', (r) => r.setting('wireCodes', on));
}
