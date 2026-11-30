import { combine, setValue, suggestValue, T, type Renumbering, type ValueChange } from '@voltaro/shared';
import type { ProjectSession } from './session';

/** Massenänderungen über mehrere Dokumente als ein Undo-Schritt. */
export function applyValues(session: ProjectSession, all: ValueChange[]): void {
  // Freigegebenes vorab aussondern, damit nicht ein Teil der Änderung ausgeführt wird und dann abbricht.
  const { locks, index } = session.getSnapshot();
  const frozen = ({ row }: ValueChange) => locks.has(row.locationId ?? (row.kind === 'locations' ? row.id : row.kind === 'pages' ? (index.pages.get(row.id)?.locationId ?? '') : ''));
  const changes = all.filter((c) => !frozen(c));
  if (changes.length < all.length) session.warn(T.lockedSkipped(all.length - changes.length));
  session.run(() => combine('Massenänderung', ...changes.map(({ row, to }) =>
    setValue(row.locationId ? session.open('loc', row.locationId).doc : session.doc, session.ctx, { kind: row.kind, id: row.id, field: row.field }, to))));
}

export function applyRenumbering(session: ProjectSession, list: Renumbering[]): void {
  session.run(() => combine('Neu nummerieren', ...list.map((r) =>
    suggestValue(session.open('loc', r.locationId).doc, session.ctx, { kind: 'devices', id: r.deviceId, field: 'tag' }, r.to))));
}
