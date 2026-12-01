import { beforeEach, expect, it } from 'vitest';
import { ask, current, reset, settle, subscribe } from '../src/ask-state';

beforeEach(reset);

it('beantwortet eine Rückfrage mit Ja, Nein und Abbruch', async () => {
  const yes = ask.confirm('Löschen?', 'Löschen');
  expect(current()).toMatchObject({ kind: 'confirm', message: 'Löschen?', action: 'Löschen' });
  settle(true);
  expect(await yes).toBe(true);
  expect(current()).toBeNull();

  const no = ask.confirm('Noch einmal?', 'Ja');
  settle(false);
  expect(await no).toBe(false);
});

it('stellt mehrere Fragen nacheinander, in der Reihenfolge des Eintreffens', async () => {
  const seen: string[] = [];
  const first = ask.confirm('Erste', 'Ja').then((v) => seen.push(`erste ${v}`));
  const second = ask.confirm('Zweite', 'Ja').then((v) => seen.push(`zweite ${v}`));
  expect(current()).toMatchObject({ message: 'Erste' });
  settle(true);
  await first;
  expect(current()).toMatchObject({ message: 'Zweite' });
  settle(false);
  await second;
  expect(seen).toEqual(['erste true', 'zweite false']);
  expect(current()).toBeNull();
});

it('liefert die Felder eines Formulars oder null beim Abbruch', async () => {
  const filled = ask.form('Gerätekasten', [{ label: 'Name', value: '' }, { label: 'Oben', value: 'L, N' }], 'Anlegen');
  expect(current()).toMatchObject({ kind: 'form', title: 'Gerätekasten', fields: [{ label: 'Name' }, { label: 'Oben', value: 'L, N' }] });
  settle(['Steuergerät', 'L, N']);
  expect(await filled).toEqual(['Steuergerät', 'L, N']);

  const cancelled = ask.form('Gerätekasten', [{ label: 'Name', value: '' }], 'Anlegen');
  settle(null);
  expect(await cancelled).toBeNull();
});

it('meldet den Wechsel der Frage und lässt ein überzähliges Antworten ins Leere laufen', () => {
  let calls = 0;
  const stop = subscribe(() => { calls++; });
  void ask.confirm('A', 'Ja');
  settle(true);
  expect(calls).toBe(2);
  settle(true);
  expect(calls).toBe(2);
  stop();
  void ask.confirm('B', 'Ja');
  expect(calls).toBe(2);
});
