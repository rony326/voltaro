import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '../src';
import { A, B, plant, sync } from './plant';

const lox = (slug: string) => S.LOXONE_LIBRARY.find((s) => s.id === `loxone:${slug}`)!;
const labels = (slug: string) => S.channelsOf(lox(slug)).map((c) => c.label);
const range = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);

type Page = ReturnType<ReturnType<typeof plant>['page']>;
/** Setzt ein Loxone-Gerät auf die Seite; x, y in mm. */
const placeLoxone = (page: Page, slug: string, x: number, y: number) => S.insertFragment(page.target, A, S.symbolFragment(lox(slug)), [x * 100, y * 100]).ids[0]!;
const deviceOf = (page: Page, id: string) => page.model().placements.get(id)!.deviceId!;
/** Angezeigte Anschlussnamen eines Kontakts in der Reihenfolge seiner Anschlüsse. */
function names(p: ReturnType<typeof plant>, page: Page, id: string, doc = page.doc): string[] {
  const placement = S.readPage(doc).placements.get(id)!;
  const symbol = S.readSymbols(p.index).get(placement.symbol)!;
  return symbol.pins.map((pin) => placement.pinNames?.[pin.id]?.value ?? pin.name);
}
const channel = (slug: string, label: string) => S.channelsOf(lox(slug)).find((c) => c.label === label)!;

describe('Kanäle aus den Anschlüssen', () => {
  it('Miniserver: Relaisausgänge, Digital- und Analogeingänge', () => {
    expect(labels('miniserver')).toEqual([...range('Q', 8), ...range('I', 8), ...range('AI', 4)]);
    expect(channel('miniserver', 'Q1')).toMatchObject({ id: 'Q1', kind: 'relay', pins: ['Q1.1', 'Q1.2'] });
    expect(channel('miniserver', 'I3')).toMatchObject({ kind: 'input', pins: ['I3'] });
    expect(channel('miniserver', 'AI2')).toMatchObject({ kind: 'analogIn', pins: ['AI2'] });
  });
  it('Relay, Dimmer, AI und AO Extension', () => {
    expect(labels('relay-extension')).toEqual(range('Q', 14));
    expect(labels('dimmer-extension')).toEqual([...range('I', 8), ...range('AQ', 4)]);
    expect(channel('dimmer-extension', 'AQ2')).toMatchObject({ kind: 'dimmer', pins: ['AQ2'] });
    expect(channel('ai-extension', 'AI1')).toMatchObject({ kind: 'analogIn', pins: ['AI1 +', 'AI1 -'] });
    expect(labels('ai-extension')).toEqual(range('AI', 8));
    expect(channel('ao-extension', 'AQ4')).toMatchObject({ kind: 'analogOut', pins: ['AQ4'] });
  });
  it('Nano: Relais, Eingänge und Dimmer nach den Namen am Gerät', () => {
    expect(labels('nano-io-air')).toEqual(['Q1', 'Q2', ...range('I', 6)]);
    expect(channel('nano-io-air', 'Q2')).toMatchObject({ kind: 'relay', pins: ["L''.1", "L''.2"] });
    expect(S.channelsOf(lox('nano-2-relay-tree'))).toEqual([
      { id: 'UP', label: 'UP', kind: 'relay', pins: ['COMMON', 'UP'] }, { id: 'DOWN', label: 'DOWN', kind: 'relay', pins: ['COMMON', 'DOWN'] },
    ]);
    expect(channel('nano-di-tree', 'I6')).toMatchObject({ kind: 'input', pins: ['6'] });
    expect(labels('nano-dimmer-air')).toEqual(['Dim 1', 'Dim 2']);
    expect(channel('nano-dimmer-air', 'Dim 1')).toMatchObject({ kind: 'dimmer', pins: ['Dim 1', 'Dim 1 N'] });
    expect(labels('nano-relay-air')).toEqual(['Load']);
  });
  it('Geräte ohne Kanäle und gewöhnliche Symbole', () => {
    expect(S.channelsOf(lox('touch-tree'))).toEqual([]);
    expect(S.channelsOf(lox('miniserver-go'))).toEqual([]);
    expect(S.channelsOf(undefined)).toEqual([]);
  });
  it('Anschlussnamen des Kontakts: zwei Klemmen oder eine', () => {
    expect(S.channelNames(channel('miniserver', 'Q1'))).toEqual({ 1: 'Q1.1', 2: 'Q1.2' });
    expect(S.channelNames(channel('miniserver', 'I1'))).toEqual({ 1: 'I1', 2: '' });
  });
  it('Funktion: Kanalkontakt ist Kontakt, Loxone-Kästen führen wie eine Spule, auch eingefrorene ältere Fassungen', () => {
    expect(S.keyFunction('basis:kanalkontakt@1')).toBe('contact');
    expect(S.keyFunction('loxone:miniserver@3')).toBe('coil');
    expect(S.keyFunction('loxone:miniserver@2')).toBe('coil');
    expect(S.contactDigits('basis:kanalkontakt@1')).toBeNull();
    const symbol = S.LIBRARY.find((s) => s.id === S.CHANNEL_CONTACT)!;
    expect(symbol.pins.map((p) => p.id)).toEqual(['1', '2']);
    expect(symbol.pins.map((p) => p.name)).toEqual(['?', '?']);
  });
});

describe('Kanalkontakt im Strompfad', () => {
  /** Miniserver auf Seite 1, Kanalkontakt auf Seite 2 desselben Schranks, dem Miniserver zugeordnet. */
  function setup() {
    const p = plant();
    const a = p.page(p.s1, '1'), b = p.page(p.s1, '2');
    const box = placeLoxone(a, 'miniserver', 200, 100);
    const k = deviceOf(a, box);
    const contact = b.place('kanalkontakt', 130, 60);
    S.assignToDevice(b.doc, A, p.project(), contact, k, p.s1.id);
    return { p, a, b, box, k, contact };
  }

  it('die Wahl setzt die Anschlussnamen; Spiegel am Gerät, Rückverweis am Kontakt', () => {
    const { p, a, b, box, contact } = setup();
    expect(names(p, b, contact)).toEqual(['?', '?']);
    S.setChannel(b.doc, A, contact, channel('miniserver', 'Q1'));
    expect(names(p, b, contact)).toEqual(['Q1.1', 'Q1.2']);
    expect(b.model().placements.get(contact)!.pinNames!['1']!.mode).toBe('manual');
    expect(p.texts(box)).toEqual(['Q1.1/Q1.2  2.3']);
    expect(p.texts(contact)).toEqual(['(1.5)']);
    expect(p.project().annotations.get(box)![0]!.jump).toEqual({ pageId: b.id, placementId: contact });
    expect(p.project().annotations.get(contact)![0]!.jump).toEqual({ pageId: a.id, placementId: box });
    // Der Gerätekasten führt das Gerät an.
    expect(p.project().byDevice.get(deviceOf(a, box))![0]!.placement.id).toBe(box);
    // Ein Kanal mit einer Klemme: ein Name im Spiegel.
    S.setChannel(b.doc, A, contact, channel('miniserver', 'I2'));
    expect(names(p, b, contact)).toEqual(['I2', '']);
    expect(p.texts(box)).toEqual(['I2  2.3']);
    expect(p.codes('contact-duplicate')).toEqual([]);
  });
  it('der Spiegel steht links vom Kasten unter dem Kennzeichen', () => {
    const { p, box } = setup();
    const mirror = p.project().annotations.get(box)![0]!.shape;
    const tagAt = lox('miniserver').tagAt!.at;
    expect(mirror.anchor).toBe('end');
    expect(mirror.at[0]).toBe(20000 + tagAt[0]);
    expect(mirror.at[1]).toBeGreaterThan(10000 + tagAt[1]);
  });
  it('ohne Kanal zeigt der Spiegel «?»; ohne Gerät mit Kanälen kein Fehler', () => {
    const { p, a, b, box } = setup();
    expect(p.texts(box)).toEqual(['?  2.3']);
    const alone = b.place('kanalkontakt', 200, 60);
    expect(p.texts(alone)).toEqual([]);
    const touch = placeLoxone(a, 'touch-tree', 300, 100);
    const other = b.place('kanalkontakt', 250, 60);
    S.assignToDevice(b.doc, A, p.project(), other, deviceOf(a, touch), p.s1.id);
    expect(S.channelsOf(p.project().byDevice.get(deviceOf(a, touch))![0]!.symbol)).toEqual([]);
    expect(p.texts(touch)).toEqual([expect.stringMatching(/^\? {2}2\./)]);
    expect(p.codes('contact-duplicate')).toEqual([]);
  });
  it('doppelt belegter Kanal wird gemeldet, gelöschte Kontakte fallen aus Spiegel und Prüfung', () => {
    const { p, b, box, k, contact } = setup();
    const c = p.page(p.s1, '3');
    const second = c.place('kanalkontakt', 90, 60);
    S.assignToDevice(c.doc, A, p.project(), second, k, p.s1.id);
    S.setChannel(b.doc, A, contact, channel('miniserver', 'Q1'));
    S.setChannel(c.doc, A, second, channel('miniserver', 'Q1'));
    const issues = p.codes('contact-duplicate');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ id: second, pageId: c.id, values: [expect.any(String), 'Q1.1/Q1.2'] });
    expect(p.texts(box)).toEqual(['Q1.1/Q1.2  2.3', 'Q1.1/Q1.2  3.2']);
    // Ein anderer Kanal ist kein Doppel.
    S.setChannel(c.doc, A, second, channel('miniserver', 'Q2'));
    expect(p.codes('contact-duplicate')).toEqual([]);
    S.setChannel(c.doc, A, second, channel('miniserver', 'Q1'));
    S.removeElements(c.doc, A, [second]);
    expect(p.codes('contact-duplicate')).toEqual([]);
    expect(p.texts(box)).toEqual(['Q1.1/Q1.2  2.3']);
    const used = S.usedChannels(p.project(), k, 'neu');
    expect([...used.keys()]).toEqual([S.keyOfChannel(channel('miniserver', 'Q1'))]);
    expect(used.get('Q1.1/Q1.2')!.placement.id).toBe(contact);
    expect(S.usedChannels(p.project(), k, contact).size).toBe(0);
  });
  it('gemeinsamer Anschluss zweier Kanäle ist kein Doppel', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const nano = placeLoxone(a, 'nano-2-relay-tree', 200, 100);
    const [up, down] = [a.place('kanalkontakt', 60, 60), a.place('kanalkontakt', 90, 60)];
    for (const [c, label] of [[up, 'UP'], [down, 'DOWN']] as const) {
      S.assignToDevice(a.doc, A, p.project(), c, deviceOf(a, nano), p.s1.id);
      S.setChannel(a.doc, A, c, channel('nano-2-relay-tree', label));
    }
    expect(names(p, a, up)).toEqual(['COMMON', 'UP']);
    expect(p.codes('contact-duplicate')).toEqual([]);
  });
  it('Nummerierung der Kontakte und Kennzeichen überschreiben die Kanalnamen nicht', () => {
    const { p, a, b, k, contact } = setup();
    S.setChannel(b.doc, A, contact, channel('miniserver', 'Q3'));
    // Ein gewöhnlicher Schliesser am selben Gerät erhält seine Nummer, der Kanalkontakt bleibt.
    const make = b.place('schliesser', 200, 60);
    S.assignToDevice(b.doc, A, p.project(), make, k, p.s1.id);
    expect(names(p, b, make)).toEqual(['13', '14']);
    expect(S.planContactRenumber(p.project(), k).map((r) => r.placementId)).not.toContain(contact);
    S.assignContactNames(b.doc, A, contact, { 1: '13', 2: '14' });
    S.assignToDevice(b.doc, A, p.project(), contact, k, p.s1.id);
    expect(names(p, b, contact)).toEqual(['Q3.1', 'Q3.2']);
    // Kennzeichen des Geräts ändern, Gerät und Kontakt kopieren: Namen bleiben.
    S.setValue(p.s1.doc, A, { kind: 'devices', id: k, field: 'tag' }, '-KM1');
    expect(names(p, b, contact)).toEqual(['Q3.1', 'Q3.2']);
    const box = [...a.model().placements.values()][0]!.id;
    const fragment = S.extractFragment(b.model(), S.readSymbols(p.index), [contact]);
    const copy = S.insertFragment(b.target, A, fragment, [30000, 9000]).ids[0]!;
    expect(names(p, b, copy)).toEqual(['Q3.1', 'Q3.2']);
    expect(p.texts(box)).toContain('Q3.1/Q3.2  2.3');
  });
  it('gleichzeitige Wahl zweier Personen ergibt einen Konflikt wie bei anderen Angaben', () => {
    const { p, b, contact } = setup();
    const other = new Y.Doc();
    sync(b.doc, other);
    S.setChannel(b.doc, A, contact, channel('miniserver', 'Q1'));
    S.setChannel(other, B, contact, channel('miniserver', 'Q2'));
    sync(b.doc, other);
    const pin = b.model().placements.get(contact)!.pinNames!['1']!;
    expect(pin.conflict).toBe(true);
    expect(pin.candidates.map((c) => c.v).sort()).toEqual(['Q1.1', 'Q2.1']);
    expect(S.extractPage(b.model()).p.find((e) => e[0] === contact)![7]!.pf).toEqual(['1', '2']);
    expect(S.channelOf(S.channelsOf(lox('miniserver')), S.readPage(b.doc).placements.get(contact)!)).toBeDefined();
    // Eine neue Wahl löst den Konflikt.
    S.setChannel(b.doc, A, contact, channel('miniserver', 'Q5'));
    expect(names(p, b, contact)).toEqual(['Q5.1', 'Q5.2']);
    expect(b.model().placements.get(contact)!.pinNames!['1']!.conflict).toBe(false);
  });
  it('Undo stellt die vorige Wahl wieder her', () => {
    const { p, b, contact } = setup();
    S.setChannel(b.doc, A, contact, channel('miniserver', 'Q1'));
    const history = new S.CommandHistory(A);
    history.push(S.setChannel(b.doc, A, contact, channel('miniserver', 'Q2')));
    history.undo();
    expect(names(p, b, contact)).toEqual(['Q1.1', 'Q1.2']);
  });
});

describe('Befunde zum Kanalkontakt', () => {
  const logo = () => S.WAVESHARE_LIBRARY[0]!;
  it('Geräte ohne Kanalträger bieten keine Kanäle an, auch mit Relaisklemmen (Waveshare)', () => {
    expect(S.channelsOf(logo())).toEqual([]);
    const p = plant();
    const a = p.page(p.s1, '1');
    const box = S.insertFragment(a.target, A, S.symbolFragment(logo()), [20000, 10000]).ids[0]!;
    const contact = a.place('kanalkontakt', 60, 60);
    S.assignToDevice(a.doc, A, p.project(), contact, deviceOf(a, box), p.s1.id);
    expect(S.channelSource(p.project(), deviceOf(a, box))).toBeUndefined();
  });
  it('«kein Kanal» setzt die Anschlüsse auf «?» zurück; Undo stellt die Wahl wieder her, auch die erste', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const box = placeLoxone(a, 'miniserver', 200, 100);
    const contact = a.place('kanalkontakt', 60, 60);
    S.assignToDevice(a.doc, A, p.project(), contact, deviceOf(a, box), p.s1.id);
    const history = new S.CommandHistory(A);
    history.push(S.setChannel(a.doc, A, contact, channel('miniserver', 'Q1')));
    history.push(S.clearChannel(a.doc, A, contact));
    expect(names(p, a, contact)).toEqual(['?', '?']);
    expect(S.channelOf(S.channelsOf(lox('miniserver')), a.model().placements.get(contact)!)).toBeUndefined();
    expect(p.texts(box)).toEqual(['?  1.2']);
    // Ohne Wahl schreibt «kein Kanal» nichts.
    expect(S.clearChannel(a.doc, A, contact).changes).toEqual([]);
    history.undo();
    expect(names(p, a, contact)).toEqual(['Q1.1', 'Q1.2']);
    history.undo();
    expect(names(p, a, contact)).toEqual(['?', '?']);
    expect(a.model().placements.get(contact)!.pinNames ?? {}).toEqual({});
  });
  it('gewöhnlicher Kontakt mit den Namen eines Kanals und Kanalkontakt auf demselben Kanal sind ein Doppel', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const box = placeLoxone(a, 'miniserver', 200, 100);
    const k = deviceOf(a, box);
    const [contact, make] = [a.place('kanalkontakt', 60, 60), a.place('schliesser', 100, 60)];
    S.assignToDevice(a.doc, A, p.project(), contact, k, p.s1.id);
    S.assignToDevice(a.doc, A, p.project(), make, k, p.s1.id);
    S.setChannel(a.doc, A, contact, channel('miniserver', 'Q1'));
    expect(p.codes('contact-duplicate')).toEqual([]);
    S.setValue(a.doc, A, { kind: 'placements', id: make, field: 'pin:13' }, 'Q1.1');
    S.setValue(a.doc, A, { kind: 'placements', id: make, field: 'pin:14' }, 'Q1.2');
    expect(p.codes('contact-duplicate')).toHaveLength(1);
    expect(p.codes('contact-duplicate')[0]!.values[1]).toBe('Q1.1/Q1.2');
    // Ein Kanal mit einer Klemme gegen einen gleich benannten Anschluss.
    S.setChannel(a.doc, A, contact, channel('miniserver', 'I2'));
    expect(p.codes('contact-duplicate')).toEqual([]);
    S.setValue(a.doc, A, { kind: 'placements', id: make, field: 'pin:14' }, 'I2');
    expect(p.codes('contact-duplicate')).toHaveLength(1);
    // Zwei gewöhnliche Kontakte melden weiterhin die einzelnen Nummern.
    S.setChannel(a.doc, A, contact, channel('miniserver', 'Q5'));
    const other = a.place('schliesser', 140, 60);
    S.assignToDevice(a.doc, A, p.project(), other, k, p.s1.id);
    S.setValue(a.doc, A, { kind: 'placements', id: other, field: 'pin:13' }, 'Q1.1');
    expect(p.codes('contact-duplicate')[0]!.values[1]).toBe('Q1.1');
  });
});

describe('DMX4ALL-Kanäle aus den Anschlüssen', () => {
  const dmx = (slug: string) => S.DMX4ALL_LIBRARY.find((s) => s.id === `dmx4all:${slug}`)!;
  const of = (slug: string) => S.channelsOf(dmx(slug));
  const list = (slug: string) => of(slug).map((c) => `${c.label}:${c.kind}:${c.pins.join('/')}`);
  const relays = (n: number) => range('', n).map((k) => `Relais ${k}:relay:${k}.1/${k}.2`);

  it('Relais: je Relais die Klemmen .1/.2, beim Wechsler ohne .3', () => {
    for (const t of ['dmx-relais-8-inrush', 'dmx-relais-8-inrush-plus']) expect(list(t), t).toEqual(relays(8));
    expect(list('dmx-relais-2-inrush')).toEqual(relays(2));
    expect(list('dmx-relais-2')).toEqual(relays(2));
  });
  it('Relais und Analog: Relais, dann Analogausgänge', () => {
    const analog = range('ANALOG', 4).map((a) => `${a}:analogOut:${a}`);
    expect(list('dmx-relais-analog-interface-4')).toEqual([...relays(4), ...analog]);
    expect(list('artnet-relais-analog-interface-4')).toEqual([...relays(4), ...analog]);
    expect(list('dmx-relais-analog-interface-1')).toEqual([...relays(1), 'ANALOG:analogOut:ANALOG']);
    expect(list('dmx-analog-0-10v-8-kanal')).toEqual(range('OUT', 8).map((o) => `${o}:analogOut:${o}`));
    expect(list('dmx-analog-0-10v-1-kanal')).toEqual(['OUT:analogOut:OUT+']);
  });
  it('LED-Dimmer: Ausgänge, Farben und PWM als Dimmerkanäle', () => {
    for (const t of ['x9', 'x9hr', 'x9hr-plus', 'x9hrx', 'x9hrx-plus']) expect(list(`dmx-led-dimmer-${t}`), t).toEqual(range('OUT', 9).map((o) => `${o}:dimmer:${o}`));
    expect(list('dmx-led-dimmer-cc4')).toEqual(range('OUT', 4).map((o) => `${o}:dimmer:${o}-/${o}+`));
    expect(list('dmx-led-dimmer-cc1')).toEqual(['OUT:dimmer:OUT-/OUT+']);
    expect(list('artnet-led-dimmer-4-mk2')).toEqual(range('OUT', 4).map((o) => `${o}:dimmer:${o}`));
    expect(list('artnet-led-dimmer-6')).toEqual([...range('IN', 2).map((i) => `${i}:input:${i}`), ...range('OUT', 6).map((o) => `${o}:dimmer:${o}`)]);
    // Farbkanäle in der Reihenfolge R, G, B, W, auch wenn das Gerät sie anders anordnet.
    expect(list('dmx-led-dimmer-4')).toEqual(['R', 'G', 'B', 'W'].map((c) => `${c}:dimmer:${c} (-)`));
    expect(list('dmx-led-dimmer-maxirgb-rdm')).toEqual(['R', 'G', 'B'].map((c) => `${c}:dimmer:${c} (-)`));
    expect(list('dmx-led-dimmer-bb4-mk2')).toEqual(range('LED', 4).map((l) => `${l}:dimmer:${l}+/${l}-`));
    expect(list('dmx-led-dimmer-xs3')).toEqual(range('OUT', 3).map((o) => `${o}:dimmer:${o}`));
    expect(list('dmx-pwm-8')).toEqual([...range('PWM', 6), 'PWM8'].map((o) => `${o}:dimmer:${o}`));
    const rgb = of('dmx-led-dimmer-16xrgb');
    expect(rgb.filter((c) => c.kind === 'dimmer')).toHaveLength(48);
    // Haupt-DMX (IN, OUT) des Dimmers ist kein Kanal.
    expect(rgb.filter((c) => c.kind === 'dmx')).toEqual([]);
    expect(rgb.slice(0, 4).map((c) => `${c.label}:${c.kind}:${c.pins.join('/')}`)).toEqual(['1 R:dimmer:1 R', '1 G:dimmer:1 G', '1 B:dimmer:1 B', '2 R:dimmer:2 R']);
  });
  it('DMX-Gruppen und Eingänge', () => {
    const groups = (names: string[]) => names.map((g) => `${g}:dmx:${g} DMX+/${g} DMX-`);
    expect(list('dmx-splitter-6')).toEqual([`IN:dmx:IN DMX+/IN DMX-`, `THRU:dmx:THRU DMX+/THRU DMX-`, ...groups(range('OUT', 6))]);
    expect(list('dmx-splitter-4-rdm')).toEqual([`IN:dmx:IN DMX+/IN DMX-`, ...groups(range('OUT', 4))]);
    expect(list('artnet-player-x8')).toEqual([...range('IN', 8).map((i) => `${i}:input:${i}`), 'DMX1:dmx:DMX1 DMX+/DMX1 DMX-', 'DMX2:dmx:DMX2 DMX+/DMX2 DMX-']);
    expect(list('dmx-merger-mk3-2in-1out')).toEqual(['DMX OUT:dmx:DMX OUT+/DMX OUT-', 'DMX1:dmx:DMX1+/DMX1-', 'DMX2:dmx:DMX2+/DMX2-']);
    // Haupt-DMX der Anschlussdose: keine Kanäle.
    expect(of('dmx-twinpoe-ap-rdm')).toEqual([]);
    expect(of('artnet-dmx-mux24').map((c) => c.label)).toEqual(range('IN', 24));
    expect(list('dmx-stepper-rdm')).toEqual(['IN1:input:IN1', 'IN2:input:IN2']);
  });
  it('ohne Kanäle: Haupt-DMX, Versorgung, Pixel, Demux, DSI/DALI, Servo', () => {
    for (const t of ['dmx-universal-demux', 'dmx-dsi-dali-interface-8', 'dmx-servo-control-2', 'artnet-pixxcontrol-px2', 'dmx-stage-profi-1-1-rdm', 'dcf77-key', 'dmx-adressmodul-mit-led-display']) expect(of(t), t).toEqual([]);
  });
  it('jeder DMX4ALL-LED-Dimmer mit Ausgängen OUTn bietet sie als Dimmerkanäle an', () => {
    const dimmers = S.DMX4ALL_LIBRARY.filter((s) => /led-dimmer/.test(s.id));
    expect(dimmers.length).toBeGreaterThan(10);
    for (const s of dimmers) {
      const outs = [...new Set(s.pins.map((p) => /^(OUT\d*)(?: ?[+-])?$/.exec(p.name)?.[1]).filter((n): n is string => !!n))];
      const channels = S.channelsOf(s).filter((c) => c.kind === 'dimmer').map((c) => c.label);
      for (const o of outs) expect(channels, `${s.id} ${o}`).toContain(o);
    }
  });
  it('Splitter: Spiegel nennt DMX+ vor DMX-', () => {
    const p = plant();
    const a = p.page(p.s1, '1'), b = p.page(p.s1, '2');
    const box = S.insertFragment(a.target, A, S.symbolFragment(dmx('dmx-splitter-6')), [20000, 10000]).ids[0]!;
    const contact = b.place('kanalkontakt', 130, 60);
    S.assignToDevice(b.doc, A, p.project(), contact, deviceOf(a, box), p.s1.id);
    S.setChannel(b.doc, A, contact, of('dmx-splitter-6').find((c) => c.label === 'OUT1')!);
    expect(p.texts(box)).toEqual(['OUT1 DMX+/OUT1 DMX-  2.3']);
  });
  it('DMX4ALL-Kästen führen wie eine Spule, auch Version 1', () => {
    expect(S.isChannelCarrier('dmx4all:dmx-relais-8-inrush@2')).toBe(true);
    expect(S.keyFunction('dmx4all:dmx-relais-8-inrush@2')).toBe('coil');
    expect(S.keyFunction('dmx4all:dmx-relais-8-inrush@1')).toBe('coil');
  });
  it('Loxone RGBW: vier Dimmerkanäle an den Farbklemmen, Leuchten ohne Kanäle', () => {
    for (const t of ['rgbw-24v-dimmer-tree', 'rgbw-24v-compact-dimmer-tree', 'rgbw-24v-dimmer-air', 'rgbw-24v-compact-dimmer-air']) {
      expect(S.channelsOf(lox(t)).map((c) => `${c.label}:${c.kind}:${c.pins.join('/')}`), t).toEqual(['R', 'G', 'B', 'W'].map((c) => `${c}:dimmer:${c}`));
    }
    expect(labels('multi-extension-air')).toEqual([...range('Q', 8), ...range('I', 12), 'R', 'G', 'B', 'W']);
    expect(S.channelsOf(lox('pendulum-slim-rgbw'))).toEqual([]);
    expect(S.channelsOf(lox('dmx-extension'))).toEqual([]);
  });
  it('Kanalkontakt an einem DMX-Relais: Spiegel und Rückverweis', () => {
    const p = plant();
    const a = p.page(p.s1, '1'), b = p.page(p.s1, '2');
    const box = S.insertFragment(a.target, A, S.symbolFragment(dmx('dmx-relais-8-inrush')), [20000, 10000]).ids[0]!;
    const contact = b.place('kanalkontakt', 130, 60);
    S.assignToDevice(b.doc, A, p.project(), contact, deviceOf(a, box), p.s1.id);
    const source = S.channelSource(p.project(), deviceOf(a, box))!;
    expect(source.placement.id).toBe(box);
    S.setChannel(b.doc, A, contact, S.channelsOf(source.symbol).find((c) => c.label === 'Relais 3')!);
    expect(names(p, b, contact)).toEqual(['3.1', '3.2']);
    expect(p.texts(box)).toEqual(['3.1/3.2  2.3']);
    expect(p.texts(contact)).toEqual(['(1.5)']);
  });
});

describe('Kanalwahl an gewöhnlichen Kontakten', () => {
  const siemens = (slug: string) => S.SIEMENS_LIBRARY.find((s) => s.id === `siemens:${slug}`)!;
  const wago = (slug: string) => S.WAGO_LIBRARY.find((s) => s.id === `wago:${slug}`)!;
  const list = (symbol: S.SymbolDef) => S.channelsOf(symbol).map((c) => `${c.label}:${c.kind}:${c.pins.join('/')}${c.changeover ? ':W' : ''}`);
  /** Gerät auf Seite 1, Kontakt `slug` auf Seite 2, zugeordnet. */
  function setup(symbol: S.SymbolDef, slug: string) {
    const p = plant();
    const a = p.page(p.s1, '1'), b = p.page(p.s1, '2');
    const box = S.insertFragment(a.target, A, S.symbolFragment(symbol), [20000, 10000]).ids[0]!;
    const k = deviceOf(a, box);
    const contact = b.place(slug, 130, 60);
    S.assignToDevice(b.doc, A, p.project(), contact, k, p.s1.id);
    return { p, a, b, box, k, contact };
  }
  const pick = (symbol: S.SymbolDef, label: string) => S.channelsOf(symbol).find((c) => c.label === label)!;

  it('Schliesser am Miniserver: Q1 statt 13/14, Spiegel und Rückverweis', () => {
    const { p, b, box, k, contact } = setup(lox('miniserver'), 'schliesser');
    expect(names(p, b, contact)).toEqual(['13', '14']);
    S.setChannel(b.doc, A, contact, channel('miniserver', 'Q1'));
    expect(names(p, b, contact)).toEqual(['Q1.1', 'Q1.2']);
    expect(b.model().placements.get(contact)!.pinNames!['13']!.mode).toBe('manual');
    expect(p.texts(box)).toEqual(['Q1.1/Q1.2  2.3']);
    expect(p.texts(contact)).toEqual(['(1.5)']);
    expect(S.channelOf(S.channelsOf(lox('miniserver')), S.readPage(b.doc).placements.get(contact)!)?.label).toBe('Q1');
    expect([...S.usedChannels(p.project(), k, 'neu').keys()]).toEqual(['Q1.1/Q1.2']);
  });
  it('«Kein Kanal» am Schliesser vergibt wieder die nächste freie Nummer', () => {
    const { p, b, k, contact } = setup(lox('miniserver'), 'schliesser');
    S.setChannel(b.doc, A, contact, channel('miniserver', 'Q1'));
    const other = b.place('schliesser', 200, 60);
    S.assignToDevice(b.doc, A, p.project(), other, k, p.s1.id);
    expect(names(p, b, other)).toEqual(['13', '14']);
    S.clearChannel(b.doc, A, contact, p.project());
    expect(names(p, b, contact)).toEqual(['23', '24']);
    expect(b.model().placements.get(contact)!.pinNames!['13']!.mode).toBe('auto');
    expect(p.codes('contact-duplicate')).toEqual([]);
  });
  it('passende Kanäle je Symbol: Öffner an Loxone gesperrt, Schliesser nur Relais', () => {
    const miniserver = S.channelsOf(lox('miniserver'));
    expect(S.channelsFor(miniserver, 'basis:schliesser@1').map((c) => c.label)).toEqual(['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8']);
    expect(S.channelsFor(miniserver, 'basis:oeffner@1')).toEqual([]);
    expect(S.channelsFor(miniserver, 'basis:wechsler@1')).toEqual([]);
    expect(S.channelsFor(miniserver, S.CHANNEL_CONTACT + '@1')).toHaveLength(miniserver.length);
    expect(S.channelSymbol('basis:schliesser@1')).toBe(true);
    expect(S.channelSymbol('basis:schuetz-spule@1')).toBe(false);
    // Eine Wahl, die nicht zum Symbol passt, schreibt nichts.
    const { b, contact } = setup(lox('miniserver'), 'oeffner');
    expect(S.setChannel(b.doc, A, contact, channel('miniserver', 'Q1')).changes).toEqual([]);
  });
  it('LOGO!: Relais, Digitalausgänge und Eingänge; führt wie eine Spule', () => {
    expect(list(siemens('logo-230rce'))).toEqual([...range('Q', 4).map((q) => `${q}:relay:${q}.1/${q}.2`), ...range('I', 8).map((i) => `${i}:input:${i}`)]);
    expect(list(siemens('logo-24ce')).filter((c) => c.includes(':output:'))).toEqual(range('Q', 4).map((q) => `${q}:output:${q}`));
    expect(S.keyFunction('siemens:logo-230rce@1')).toBe('coil');
    expect(S.channelsOf(siemens('logo-am2'))).toEqual([]);
    const { p, b, box, contact } = setup(siemens('logo-230rce'), 'schliesser');
    S.setChannel(b.doc, A, contact, pick(siemens('logo-230rce'), 'Q2'));
    expect(names(p, b, contact)).toEqual(['Q2.1', 'Q2.2']);
    expect(p.texts(box)).toEqual(['Q2.1/Q2.2  2.3']);
  });
  it('WAGO 750: Ein- und Ausgänge, Relais als Schliesser und als Wechsler', () => {
    expect(list(wago('750-430')).slice(0, 3)).toEqual(['DI 1:input:1 DI 1', 'DI 2:input:5 DI 2', 'DI 3:input:2 DI 3']);
    expect(list(wago('750-430'))).toHaveLength(8);
    expect(list(wago('750-530')).slice(0, 2)).toEqual(['DO 1:output:1 DO 1', 'DO 2:output:5 DO 2']);
    expect(list(wago('750-528'))[0]).toBe('DO 1:output:DO 1.1/DO 1.2');
    expect(list(wago('750-513'))).toEqual(['Relais 1:relay:13/14', 'Relais 2:relay:23/24']);
    expect(list(wago('750-515'))).toEqual(range('', 4).map((n) => `Relais ${n}:relay:${n}3/${n}4`));
    expect(list(wago('750-514'))).toEqual(['Relais 1:relay:11/12/14:W', 'Relais 2:relay:21/22/24:W']);
    expect(S.channelsOf(wago('750-523'))).toEqual([]);
    expect(S.keyFunction('wago:750-514@1')).toBe('coil');
    expect(S.keyFunction('wago-view:750-514@1')).not.toBe('coil');
    const changeover = S.channelsOf(wago('750-514'));
    expect(S.channelsFor(changeover, 'basis:oeffner@1')).toHaveLength(2);
    expect(S.channelNames(changeover[1]!, 'basis:wechsler@1')).toEqual({ 11: '21', 12: '22', 14: '24' });
    expect(S.channelNames(changeover[1]!, 'basis:oeffner@1')).toEqual({ 21: '21', 22: '22' });
    expect(S.channelNames(changeover[1]!, 'basis:schliesser@1')).toEqual({ 13: '21', 14: '24' });
    expect(S.channelsFor(S.channelsOf(wago('750-430')), 'basis:schliesser@1')).toEqual([]);
    expect(S.channelsFor(S.channelsOf(wago('750-528')), 'basis:schliesser@1')).toHaveLength(4);
    const { p, b, box, k, contact } = setup(wago('750-514'), 'wechsler');
    S.setChannel(b.doc, A, contact, changeover[0]!);
    expect(names(p, b, contact)).toEqual(['12', '14', '11']);
    // Der Spiegel nennt die Klemmen in der Reihenfolge ihrer Funktionsziffern, nicht der Symbolanschlüsse.
    expect(p.texts(box)).toEqual(['11/12/14  2.3']);
    // Ein Öffner auf demselben Wechsler ist ein Doppel, einer auf dem anderen nicht.
    const nc = b.place('oeffner', 200, 60);
    S.assignToDevice(b.doc, A, p.project(), nc, k, p.s1.id);
    S.setChannel(b.doc, A, nc, changeover[0]!);
    expect(p.codes('contact-duplicate')).toHaveLength(1);
    S.setChannel(b.doc, A, nc, changeover[1]!);
    expect(p.codes('contact-duplicate')).toEqual([]);
  });
});
