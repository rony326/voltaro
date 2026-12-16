/** Beschriftungen einer Auswertung (Teil von `refs.ts`): Verweistexte, Kontaktspiegel, Rückverweise, Klemmenblöcke. */
import { channelsOf } from '../channels';
import { contactDigits } from '../contacts';
import { transform, type Pt } from '../geometry';
import type { Id } from '../ids';
import { textWidth } from '../layout';
import { isBlockBox, isChannelCarrier, isJack } from '../symbols';
import { blockGroups } from '../terminal-blocks';
import type { ViewContext } from './context';
import type { RailViews } from './rails';
import type { WireViews } from './wires';
import { parseRef, wireKey, type Annotation, type Located, type Project } from './types';

/**
 * Verwendungszweck über oder unter einer Klemme in 1/100 mm: Schriftgrösse, Abstand zu Kreis oder Kästchen, Grundlinie der
 * senkrechten Schrift rechts der Leitung (die Schrift reicht von 0,55 bis 2,65 mm und bleibt so vor der nächsten Klemme im
 * Abstand von 5 mm frei), Versalhöhe der waagrechten Schrift unter der Klemme.
 */
const PURPOSE = { size: 220, gap: 50, beside: 220, rise: 170, /** Oberkante des Kennzeichens (3 mm hoch, Grundlinie 1 mm über der Mitte) samt 0,25 mm Luft. */ aboveTag: 350 };

export function annotationViews(v: ViewContext, { railTargets }: RailViews, { goalLabel, terminalPurpose, blockPurpose }: WireViews): Project['annotations'] {
  const { pages, index, devices, terminals, where, fn, incoming, refText, byDeviceGet, pinName, endName } = v;
  // Klemme und Ader am Ziel, damit der Verweis im Einzeldruck eines Schranks verständlich bleibt.
  const targetDetail = (target: Located, fromPage: Id) => {
    const parts: string[] = [];
    const entry = pages.get(target.pageId)!;
    for (const pin of target.symbol?.pins ?? []) for (const w of entry.wires.get(wireKey(target.placement.id, pin.id)) ?? []) {
      const far = entry.list[w.to];
      if (far?.placement.d) parts.push(endName(far, w.toPin));
      if (w.to === -2) for (const goal of railTargets(target, pin.id, w.toPin)) {
        if (!('at' in goal)) parts.push(goalLabel(fromPage, goal));
        else if (goal.at.placement.d) parts.push(endName(goal.at, goal.pin));
      }
      if (w.n) parts.push(`Ader ${w.n}`);
      const core = index.cores.get(w.core);
      if (core && !core.deleted) parts.push(`${index.cables.get(core.cableId)?.tag.value ?? '?'}/${core.name.value}`);
    }
    return [...new Set(parts)].join(' ');
  };
  /** Nur der von Hand gesetzte Zweck einer Klemme, sonst leer. */
  const ownPurpose = (terminalId: Id) => { const p = terminals.get(terminalId)?.purpose; return p?.mode === 'manual' ? p.value.trim() : ''; };
  /**
   * Spiegel unter der Front eines Moduls, in Papiergrösse. Passen die Klemmen in die Modulbreite, steht je Kontakt die
   * Klemme über dem Verweis; sonst (verkleinerter Massstab) eine senkrechte Zeile je Kontakt, untereinander.
   */
  const frontMirror = (l: Located, rows: { contact: Located; pins: string }[]): Annotation[] => {
    const scale = index.pages.get(l.pageId)?.scale ?? 1, size = 220 * scale;
    // Die Front setzt ihr Kennzeichen mittig über das Modul.
    const center = l.symbol?.tagAt?.at[0] ?? 0, x = l.placement.x + center, bottom = l.placement.y + Math.max(0, ...(l.symbol?.geometry ?? []).flatMap((g) => (g.t === 'line' ? g.pts.map((p) => p[1]) : [])));
    const horizontal = rows.every((r) => textWidth(r.pins, size) <= 2 * center);
    // Unter der Zeile der Beschriftung (`frontLabelShapes`: 1 mm Abstand, 2,5 mm Schrift).
    let y = bottom + 600 * scale;
    return rows.flatMap(({ contact, pins }): Annotation[] => {
      const note = (at: Pt, text: string, shape: Partial<Annotation['shape']>): Annotation => ({ kind: 'ref', key: `mirror:${contact.placement.id}`, jump: { pageId: contact.pageId, placementId: contact.placement.id },
        shape: { t: 'text', at, text, size, anchor: 'middle', to: contact.pageId, ...shape } });
      const ref = refText(l.pageId, contact), top = y;
      if (horizontal) { y += 700 * scale; return [note([x, top + 300 * scale], pins, {}), note([x, top + 600 * scale], ref, {})]; }
      const text = `${pins}  ${ref}`;
      y += textWidth(text, size) + 200 * scale;
      return [note([x + 80 * scale, top], text, { anchor: 'end', vertical: true })];
    });
  };
  const annotationCache = new Map<Id, Annotation[] | undefined>();
  const annotationsOf = (l: Located): Annotation[] => {
    const list: Annotation[] = [];
    const annotate = (key: string, offset: Pt, text: string, kind: Annotation['kind'], options: { anchor?: 'start' | 'end'; rotate?: boolean; jump?: Annotation['jump'] } = {}) => {
      const [dx, dy] = options.rotate ? transform(offset, l.placement.rot as 0, l.placement.mirror) : offset;
      // Mehrere Zeilen desselben Ankers stehen untereinander.
      const row = list.filter((a) => a.shape.anchor === (options.anchor ?? 'start')).length;
      list.push({ kind, key, ...(options.jump ? { jump: options.jump } : {}), shape: { t: 'text', at: [l.placement.x + dx, l.placement.y + dy + row * 300], text, size: 220, anchor: options.anchor ?? 'start', ...(options.jump ? { to: options.jump.pageId } : {}) } });
    };
    /** Beschriftung einer Abbruchstelle: zeigt der Pfeil nach oben oder unten, läuft sie in einer Spalte mit. */
    const annotateLink = (key: string, text: string, kind: Annotation['kind'], jump?: Annotation['jump']) => {
      if (l.placement.rot === 90 || l.placement.rot === 270) { annotate(key, [250, -250], text, kind, { rotate: true, ...(jump ? { jump } : {}) }); return; }
      const up = l.placement.rot === 0;
      const used = list.reduce((sum, a) => sum + (a.shape.vertical ? a.shape.text.length * 125 + 200 : 0), 0);
      list.push({ kind, key, ...(jump ? { jump } : {}), shape: { t: 'text', at: [l.placement.x + 80, l.placement.y + (up ? -1 : 1) * (450 + used)], text, size: 220, anchor: up ? 'start' : 'end', vertical: true, ...(jump ? { to: jump.pageId } : {}) } });
    };
    const jumpTo = (t: Located) => ({ pageId: t.pageId, placementId: t.placement.id });
    const ref = parseRef(l.placement.r ?? '');
    if (fn(l) === 'link') {
      const name = l.placement.p ? index.potentials.get(l.placement.p) : undefined;
      if (name && !name.deleted) annotateLink('potential', name.name.value, 'info');
      const target = ref.type === 'link' ? where.get(ref.placementId) : undefined;
      const targets = [...(target ? [target] : []), ...(incoming(l.placement.id) ?? []).filter((s) => s.placement.id !== target?.placement.id)];
      for (const t of targets) annotateLink(`ref:${t.placement.id}`, `→ ${refText(l.pageId, t)}${t.locationId !== l.locationId ? ` ${targetDetail(t, l.pageId)}`.trimEnd() : ''}`, 'ref', jumpTo(t));
    }
    if (ref.type === 'text') {
      const note = `→ ${ref.text} (ungeprüft)`;
      if (fn(l) === 'link') annotateLink('note', note, 'unchecked'); else annotate('note', [250, 500], note, 'unchecked');
    }
    // Kontaktspiegel unter der Spule, Rückverweis am Kontakt. Ist ein WAGO-Modul nur als Front gezeichnet, trägt die Front
    // den Spiegel (Auftraggeber, 16.12.2026).
    const group = l.placement.d ? byDeviceGet(l.placement.d) : undefined;
    const coil = group?.find((x) => fn(x) === 'coil');
    const head = coil ?? group?.find((x) => fn(x) === 'view' && channelsOf(x.symbol).length > 0);
    if (group && head) {
      // Ein Gerätekasten mit Kanälen trägt den Spiegel links, unter seinem Kennzeichen.
      const tagAt = isChannelCarrier(l.placement.s) ? l.symbol?.tagAt?.at : undefined;
      const at: Pt = tagAt ? [tagAt[0], tagAt[1] + 500] : [-150, 1100];
      if (head.placement.id === l.placement.id) {
        const rows = group.filter((x) => fn(x) === 'contact').map((contact) => {
          // Ein Kanal mit nur einem Anschluss hat einen leeren zweiten Namen.
          // Hilfskontakte nach Funktionsziffer (Wechsler 11/12/14), sonst in der Reihenfolge der Symbolanschlüsse.
          const digits = contactDigits(contact.placement.s);
          const order = digits ? Object.keys(digits).sort((x, y) => digits[x]! - digits[y]!) : (contact.symbol?.pins ?? []).map((p) => p.id);
          const pins = [...new Set(order.map((id) => pinName(contact, id)).filter(Boolean))];
          return { contact, pins: pins.length > 3 ? `${pins[0]}…${pins.at(-1)}` : pins.join('/') };
        });
        if (coil) for (const { contact, pins } of rows) annotate(`mirror:${contact.placement.id}`, at, `${pins}  ${refText(l.pageId, contact)}`, 'ref', { anchor: 'end', jump: jumpTo(contact) });
        else list.push(...frontMirror(l, rows));
      } else if (fn(l) === 'contact') annotate('coil', [-350, 300], `(${refText(l.pageId, head)})`, 'ref', { anchor: 'end', jump: jumpTo(head) });
    }
    // Einzelne Klemme: ihr Verwendungszweck 2 mm rechts neben dem Klemmenkreis, bei der RJ45-Buchse 2 mm rechts ihres
    // Kästchens. Importierte Klemmensymbole bleiben bei 3 mm ab der Mitte. Kästchen eines Blocks zeigen nur ihren eigenen
    // Text, über (Vorgabe) oder unter sich (Auftraggeber, 14.12.2026); abgeleitete Zwecke stehen unter dem Block.
    if (fn(l) === 'terminal' && l.placement.t) {
      const box = isBlockBox(l.placement.s);
      const text = box ? ownPurpose(l.placement.t) : terminalPurpose(l.placement.t).text;
      const side = l.placement.pa ?? (box ? 'top' : undefined);
      if (text && side) {
        // Oben oder unten (Auftraggeber, 13.12.2026), in Blattrichtung: 0,5 mm vor Kreis oder Kästchen. Bei stehender Klemme
        // senkrecht rechts der Leitung, von unten nach oben zu lesen, oben erst über der Zeile der Kennzeichen (das der
        // Nachbarklemme reicht sonst in den Text); bei liegender waagrecht mittig.
        const reach = box ? PURPOSE.aboveTag : (isJack(l.placement.s) ? 250 : 100) + PURPOSE.gap, { x, y } = l.placement;
        const upright = l.placement.rot === 0 || l.placement.rot === 180, top = side === 'top';
        const shape: Annotation['shape'] = upright
          ? { t: 'text', at: [x + PURPOSE.beside, top ? y - Math.max(reach, PURPOSE.aboveTag) : y + reach], text, size: PURPOSE.size, anchor: top ? 'start' : 'end', vertical: true }
          : { t: 'text', at: [x, top ? y - reach : y + reach + PURPOSE.rise], text, size: PURPOSE.size, anchor: 'middle' };
        list.push({ kind: 'info', key: box ? 'boxPurpose' : 'purpose', shape });
      } else if (text) annotate('purpose', [isJack(l.placement.s) ? 450 : 300, 80], text, 'info', { rotate: true });
    }
    // Klemmenblock: Kennzeichen links vom ersten Kästchen, Zweck der Leiste mittig darunter; ohne eigenen der übernommene der Kästchen.
    if (isBlockBox(l.placement.s) && l.placement.d) {
      const mates = (byDeviceGet(l.placement.d) ?? []).filter((x) => x.pageId === l.pageId && isBlockBox(x.placement.s));
      const group = blockGroups(mates, () => 0, (x): Pt => [x.placement.x, x.placement.y]).find((g) => g.includes(l));
      if (group && group[0] === l) {
        const strip = devices.get(l.placement.d);
        const [first, last] = [l.placement, group.at(-1)!.placement];
        const text = (at: Pt, value: string, key: string, size: number, anchor: 'end' | 'middle'): Annotation => ({ kind: 'info', key, shape: { t: 'text', at, text: value, size, anchor } });
        if (strip?.tag.value) list.push(text([first.x - 400, first.y + 100], strip.tag.value, 'tag', 300, 'end'));
        const purpose = strip?.data?.purpose?.value?.trim() || blockPurpose(group.flatMap((x) => (x.placement.t ? [x.placement.t] : [])));
        // Grundlinie 4,25 mm unter dem Kästchen: Kästchen mit Anschlüssen bei ±5 mm (alt) sind 7,5 mm hoch, mit ±2,5 mm 5 mm.
        const reach = Math.max(0, ...(l.symbol?.pins ?? []).map((p) => Math.abs(p.y)));
        // Unter das längste Kästchen mit Text unten rücken (senkrechte Schrift, Versalhöhe und Luft).
        const lowest = Math.max(0, ...group.map((x) => (x.placement.pa === 'bottom' && x.placement.t ? textWidth(ownPurpose(x.placement.t), PURPOSE.size) : 0)));
        const below = Math.max((reach > 250 ? 375 : 250) + 425, lowest ? PURPOSE.aboveTag + lowest + PURPOSE.size : 0);
        // Oben (Auftraggeber, 14.12.2026): über die Kästchen und deren längsten Text oben.
        const highest = Math.max(0, ...group.map((x) => (x.placement.pa !== 'bottom' && x.placement.t ? textWidth(ownPurpose(x.placement.t), PURPOSE.size) : 0)));
        const above = Math.max((reach > 250 ? 375 : 250) + 250, highest ? PURPOSE.aboveTag + highest + 120 : 0);
        const at = l.placement.pb ? Math.min(...group.map((x) => x.placement.y)) - above : Math.max(...group.map((x) => x.placement.y)) + below;
        if (purpose) list.push(text([(first.x + last.x) / 2, at], purpose, 'purpose', 220, 'middle'));
      }
    }
    return list;
  };
  const annotations: Project['annotations'] = {
    get: (id) => {
      if (!annotationCache.has(id)) { const l = where.get(id); const list = l ? annotationsOf(l) : []; annotationCache.set(id, list.length ? list : undefined); }
      return annotationCache.get(id);
    },
    values: () => [...where.keys()].flatMap((id) => { const list = annotations.get(id); return list ? [list] : []; }),
  };
  return annotations;
}
