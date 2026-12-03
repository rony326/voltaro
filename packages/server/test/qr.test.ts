import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '@voltaro/shared';
import { coverCodes, qrFor, shareUrl } from '../src/qr';

describe('QR-Code', () => {
  const url = 'https://plan.example.ch/s/abc';
  it('Kantenlänge passt zur Version, Ergebnis ist deterministisch', () => {
    const a = qrFor(url);
    expect((a.size - 21) % 4).toBe(0);
    expect(a.size).toBeGreaterThanOrEqual(21);
    expect(a.dark).toHaveLength(a.size * a.size);
    expect(qrFor(url)).toEqual(a);
  });
  it('bekannte Grössen: 29 Byte (Version 3), 43-stelliges Token (Version 5)', () => {
    expect(qrFor('https://plan.example.ch/s/abc').size).toBe(29);
    expect(qrFor(shareUrl('https://plan.example.ch', 'x'.repeat(43))).size).toBe(37); // 23 + 3 + 43 = 69 Byte > 62 (Version 4, Stufe M), also Version 5
  });
  it('längere Adressen brauchen eine grössere Version', () => {
    expect(qrFor(`${url}/${'x'.repeat(60)}`).size).toBeGreaterThan(qrFor(url).size);
  });
  it('Finder-Muster oben links: 7×7 mit dunklem Rand und dunkler Mitte', () => {
    const { size, dark } = qrFor(url);
    const at = (r: number, c: number) => dark[r * size + c];
    for (let i = 0; i < 7; i++) expect([at(0, i), at(6, i), at(i, 0), at(i, 6)]).toEqual([true, true, true, true]);
    for (let i = 1; i < 6; i++) expect([at(1, i), at(5, i), at(i, 1), at(i, 5)]).toEqual([false, false, false, false]);
    expect(at(3, 3)).toBe(true);
  });
  it('Daten sind einfache Booleans (überstehen den Worker-Aufruf)', () => {
    expect(structuredClone(qrFor(url))).toEqual(qrFor(url));
  });
  it('shareUrl hängt /s/ und das Token an den Ursprung', () => {
    expect(shareUrl('https://plan.example.ch', 'tok')).toBe('https://plan.example.ch/s/tok');
  });
});

describe('Codes für das Deckblatt', () => {
  const index = (urls: Record<string, unknown>) => {
    const doc = new Y.Doc();
    for (const [id, url] of Object.entries(urls)) doc.getMap('settings').set(S.qrUrlKey(id), url);
    return doc;
  };
  const link = qrFor('https://plan.example.ch/s/tok');
  const own = 'https://files.example.ch/S1.pdf';
  it('eigene Adresse gewinnt über den Freigabelink', () => {
    expect(coverCodes(index({ s1: own }), { s1: link })).toEqual({ s1: qrFor(own) });
  });
  it('eigene Adresse auch ohne Freigabelink, andere Schränke behalten ihren Link', () => {
    expect(coverCodes(index({ s1: own }), { s2: link })).toEqual({ s1: qrFor(own), s2: link });
    expect(coverCodes(index({ s1: own }), undefined)).toEqual({ s1: qrFor(own) });
  });
  it('ungültige Adresse zählt nicht', () => {
    expect(coverCodes(index({ s1: 'javascript:alert(1)', s2: 'ftp://a.ch/x' }), { s1: link })).toEqual({ s1: link });
  });
  it('nur gewählte Schränke', () => {
    expect(coverCodes(index({ s1: own, s2: own }), {}, ['s2'])).toEqual({ s2: qrFor(own) });
  });
});
