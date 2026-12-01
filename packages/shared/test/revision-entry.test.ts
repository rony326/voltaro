import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '../src';

const base = { id: 'snap1', kind: 'revision' as const, locationId: 'loc1', label: 'A', note: 'Erstausgabe', createdAt: '2026-03-01T10:00:00.000Z', decidedAt: null, createdBy: 'Anna Muster' };

describe('revisionFromSnapshot', () => {
  it('nimmt bei einer freigegebenen Revision das Datum der Freigabe', () => {
    const r = S.revisionFromSnapshot({ ...base, decidedAt: '2026-03-05T12:00:00.000Z' });
    expect(r).toEqual({ key: 'rev:snap1', value: { location: 'loc1', index: 'A', date: '05.03.2026', text: 'Erstausgabe', by: 'Anna Muster' } });
  });
  it('nimmt sonst das Datum der Erstellung', () => {
    expect(S.revisionFromSnapshot(base).value.date).toBe('01.03.2026');
  });
  it('rechnet in Schweizer Ortszeit', () => {
    expect(S.revisionFromSnapshot({ ...base, createdAt: '2026-03-01T23:30:00.000Z' }).value.date).toBe('02.03.2026');
  });
  it('gilt bei einem Versionsstand für das ganze Projekt, auch mit leerer Notiz', () => {
    const r = S.revisionFromSnapshot({ ...base, kind: 'version', locationId: null, note: '' });
    expect(r.value).toMatchObject({ location: null, text: '' });
  });
  it('kürzt Felder auf die Grenzen der Revisionszeile', () => {
    const r = S.revisionFromSnapshot({ ...base, label: 'x'.repeat(50), note: 'y'.repeat(900), createdBy: 'z'.repeat(300) });
    expect([r.value.index.length, r.value.text.length, r.value.by.length]).toEqual([20, 500, 100]);
    const doc = new Y.Doc();
    doc.getMap('settings').set(r.key, r.value);
    expect(S.readRevisions(doc, 'loc1')).toHaveLength(1);
  });
});

describe('hasRevisionEntry', () => {
  const doc = new Y.Doc();
  it('unterscheidet vorhanden, gelöscht und fehlend', () => {
    expect(S.hasRevisionEntry(doc, 'snap1')).toBe('none');
    const { key, value } = S.revisionFromSnapshot(base);
    doc.getMap('settings').set(key, value);
    expect(S.hasRevisionEntry(doc, 'snap1')).toBe('present');
    doc.getMap('settings').set(key, { ...value, deletedAt: 5 });
    expect(S.hasRevisionEntry(doc, 'snap1')).toBe('deleted');
  });
});
