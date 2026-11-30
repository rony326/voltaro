import { combine, setValue, suggestValue, type Renumbering, type ValueChange } from '@voltaro/shared';
import type { ProjectSession } from './session';

/** Massenänderungen über mehrere Dokumente als ein Undo-Schritt. */
export function applyValues(session: ProjectSession, changes: ValueChange[]): void {
  session.run(() => combine('Massenänderung', ...changes.map(({ row, to }) =>
    setValue(row.locationId ? session.open('loc', row.locationId).doc : session.doc, session.ctx, { kind: row.kind, id: row.id, field: row.field }, to))));
}

export function applyRenumbering(session: ProjectSession, list: Renumbering[]): void {
  session.run(() => combine('Neu nummerieren', ...list.map((r) =>
    suggestValue(session.open('loc', r.locationId).doc, session.ctx, { kind: 'devices', id: r.deviceId, field: 'tag' }, r.to))));
}
