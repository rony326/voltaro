// Erzeugt das Beispielprojekt: npx tsx scripts/make-example.ts
import fs from 'node:fs';
import * as Y from 'yjs';
import * as S from '../packages/shared/src/index';

let clock = Date.UTC(2026, 10, 30);
const ctx: S.CommandContext = { userId: 'beispiel', now: () => ++clock };
const index = S.newProjectIndex();
const docs = S.emptyProjectDocs(index);
const plant = S.createPlant(index, ctx, { tag: '=A1', name: 'Förderanlage' }).id;
const [l1, l2, l3, neutral, p24] = ['L1', 'L2', 'L3', 'N', '+24V'].map((name) => S.createPotential(index, ctx, name).id) as [string, string, string, string, string];
// Die Potenziale oben erhalten ihre Farbe aus der Tabelle; spätere Schienen bringen sie selbst mit.
S.applyColorTemplate(index, ctx);
type Stub = { pageId: string; id: string; doc: Y.Doc };
const stubs: Record<string, Stub> = {};
/** Verknüpft zwei Abbruchstellen in beide Richtungen lesbar: Quelle zeigt auf Ziel. */
const link = (from: Stub, to: Stub) => S.setValue(from.doc, ctx, { kind: 'placements', id: from.id, field: 'ref' }, S.linkValue(to.pageId, to.id));
const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`)!;

function cabinet(tag: string, name: string) {
  const id = S.createLocation(index, ctx, { plantId: plant, tag, name }).id;
  const doc = new Y.Doc();
  S.initDoc(doc);
  docs.locations.set(id, doc);
  return { id, doc };
}

function sheet(location: { id: string; doc: Y.Doc }, name: string) {
  const pageId = S.createPage(index, ctx, { locationId: location.id, name }).id;
  const pageDoc = new Y.Doc();
  S.initDoc(pageDoc);
  docs.pages.set(pageId, pageDoc);
  const target = { indexDoc: index, locationDoc: location.doc, pageDoc, locationId: location.id, pageId };
  const place = (symbol: string, x: number, y: number) => S.insertFragment(target, ctx, S.symbolFragment(lib(symbol)), [x * 100, y * 100]).ids[0]!;
  const pin = (placement: string, p: string): S.WireTarget => ({ type: 'pin', placement, pin: p });
  const wire = (a: [string, string], b: [string, string], core?: { number: string; color: string; mm2: string }) => {
    const before = new Set(S.readPage(pageDoc).connections.keys());
    if (!S.connect(pageDoc, ctx, S.readSymbols(index), pin(...a), pin(...b))) throw new Error('Verbindung fehlgeschlagen');
    if (!core) return;
    for (const id of S.readPage(pageDoc).connections.keys()) {
      if (before.has(id)) continue;
      S.setValue(pageDoc, ctx, { kind: 'connections', id, field: 'number' }, core.number);
      S.setPlain(pageDoc, ctx, { kind: 'connections', id, field: 'color' }, core.color);
      S.setPlain(pageDoc, ctx, { kind: 'connections', id, field: 'crossSection' }, core.mm2);
    }
  };
  const text = (x: number, y: number, value: string) => S.createText(pageDoc, ctx, [x * 100, y * 100], value);
  const share = (placement: string, as: string) => S.setPlain(pageDoc, ctx, { kind: 'placements', id: placement, field: 'deviceId' }, S.readPage(pageDoc).placements.get(as)!.deviceId);
  const stub = (placement: string, anschluss: string, x: number, y: number, potential: string) => {
    const link = place('abbruch', x, y);
    wire([link, '1'], [placement, anschluss]);
    // Das Potenzial der Abbruchstelle ist Quelle: Die Leitungen dahinter erben Farbe und Kürzel (shared/src/pass-through.ts).
    S.setPlain(pageDoc, ctx, { kind: 'placements', id: link, field: 'potentialId' }, potential);
    return { pageId, id: link, doc: pageDoc };
  };
  /** Herstellergerät als Gerätekasten. */
  const part = (id: string, x: number, y: number) => {
    const symbol = [...S.KNX_LIBRARY, ...S.LOXONE_LIBRARY].find((s) => s.id === id)!;
    return S.insertFragment(target, ctx, S.symbolFragment(symbol), [x * 100, y * 100]).ids[0]!;
  };
  const symbols = () => S.readSymbols(index);
  /** Angaben, mit denen neue Leitungen N und PE selbst übernehmen. */
  const link2 = () => ({ indexDoc: index, terminals: new Map([...S.readTerminals(location.doc)].map(([id, t]) => [id, { ...t, locationId: location.id }])) });
  /** Setzt die Schienen untereinander ab der Höhe `y` (mm) und liefert sie in dieser Reihenfolge. */
  const rails = (names: string[], y: number) => {
    const known = S.railSets(S.readIndex(index)).flatMap((set) => set.entries);
    const entries = names.map((name) => known.find((e) => e.name === name) ?? { name, style: 'solid' as const, tap: 'dot' as const });
    return S.placeRailSet({ indexDoc: index, pageDoc, format: 'A3L' }, ctx, entries, y * 100).ids;
  };
  const tap = (rail: string, x: number): S.WireTarget => ({ type: 'rail', rail, x: x * 100 });
  const at = (placement: string, p: string): S.WireTarget => pin(placement, p);
  /** Leitung ab einer Schiene oder einem Anschluss; `via` in mm. */
  const run = (from: S.WireTarget, to: S.WireTarget, via: [number, number][] = []) => {
    if (!S.connect(pageDoc, ctx, symbols(), from, to, via.map(([x, y]) => [x * 100, y * 100]), link2())) throw new Error('Verbindung fehlgeschlagen');
  };
  /** Mehrpolige Leitung wie im Editor; jeder Pol muss ein Gegenstück haben. */
  const multi = (from: S.WireTarget, to: S.WireTarget, count: number) => {
    const plan = S.planPoles(S.readPage(pageDoc), symbols(), S.readIndex(index), link2().terminals, from, to, count, []);
    if (plan.missing.length || plan.pairs.length !== count || !S.connectPoles(pageDoc, ctx, symbols(), plan, link2())) throw new Error('Mehrpolige Verbindung fehlgeschlagen');
  };
  /** Verwendungszweck und Angaben zum Betriebsmittel einer Darstellung. */
  const about = (placement: string, label: string, type: string, purpose: string) => {
    const id = S.readPage(pageDoc).placements.get(placement)!.deviceId!;
    [label, type, purpose].forEach((value, i) => S.setValue(location.doc, ctx, { kind: 'devices', id, field: ['label', 'type', 'purpose'][i]! }, value));
  };
  /** Abgangsklemme; `kind` kennzeichnet Neutral- und Schutzleiterklemmen. */
  const clamp = (x: number, y: number, kind?: 'n' | 'pe') => {
    const placement = place('klemme', x, y);
    if (kind) S.setPlain(location.doc, ctx, { kind: 'terminals', id: S.readPage(pageDoc).placements.get(placement)!.terminalId!, field: 'kind' }, kind);
    return placement;
  };
  /** Verschiebt das Kennzeichen einer Darstellung (mm), damit es frei steht. */
  const moveTag = (placement: string, x: number, y: number) => { S.moveLabel(pageDoc, ctx, placement, 'tag', [x * 100, y * 100]); };
  return { place, part, wire, text, share, stub, moveTag, rails, tap, at, run, multi, about, clamp, pageDoc, pageId };
}

const main = cabinet('+S1', 'Hauptschrank');
let channelContact!: { doc: Y.Doc; id: string };
{
  const p = sheet(main, 'Motorabgang Förderband');
  // Alle Geräte mittig in Pfad 2 (Einfügepunkt = Pfadmitte, Pole auf den festen Plätzen −5/0/+5 mm).
  const f = p.place('ls-3p', 77.5, 60), q = p.place('hauptkontakte-3p', 77.5, 110), m = p.place('motor-3ph', 77.5, 190), pe = p.place('pe', 97.5, 215);
  // Ohne Text im Feld «Aderfarbe»: Farbe und Kürzel (BR, SW, GR) kommen von den Potenzialen oben und laufen durch
  // Leitungsschutzschalter und Hauptkontakte bis zum Motor.
  [['2', '1'], ['4', '3'], ['6', '5']].forEach(([a, b], i) => p.wire([f, a!], [q, b!], { number: String(i + 1), color: '', mm2: '2.5' }));
  [['2', 'U1'], ['4', 'V1'], ['6', 'W1']].forEach(([a, b], i) => p.wire([q, a!], [m, b!], { number: String(i + 4), color: '', mm2: '2.5' }));
  p.wire([m, 'PE'], [pe, 'PE']);
  p.text(90, 35, 'Hauptstromkreis 3 × 400 V');
  stubs.l1 = p.stub(f, '1', 72.5, 45, l1);
  p.stub(f, '3', 77.5, 45, l2);
  p.stub(f, '5', 82.5, 45, l3);
}
{
  const p = sheet(main, 'Steuerung');
  const f = p.place('ls-1p', 77.5, 50), off = p.place('taster-oe', 77.5, 80), on = p.place('taster-s', 77.5, 110), coil = p.place('schuetz-spule', 77.5, 150);
  const hold = p.place('schliesser', 117.5, 110), lamp = p.place('meldeleuchte', 157.5, 150), n = p.place('n', 77.5, 185);
  p.share(hold, coil);
  p.wire([f, '2'], [off, '21']);
  p.wire([off, '22'], [on, '13']);
  p.wire([on, '14'], [coil, 'A1']);
  p.wire([off, '22'], [hold, '13']);
  p.wire([hold, '14'], [coil, 'A1']);
  p.wire([hold, '14'], [lamp, 'X1']);
  p.wire([coil, 'A2'], [n, 'N']);
  p.wire([coil, 'A2'], [lamp, 'X2']);
  const signal = p.place('abbruch', 157.5, 100);
  const relais = p.place('relais-spule', 157.5, 120);
  p.wire([signal, '1'], [relais, 'A1']);
  p.wire([relais, 'A2'], [lamp, 'X2']);
  S.setPlain(p.pageDoc, ctx, { kind: 'placements', id: signal, field: 'potentialId' }, p24);
  stubs.signal = { pageId: p.pageId, id: signal, doc: p.pageDoc };
  p.text(85, 25, 'Selbsthaltung mit Betriebsmeldung');
  link(p.stub(f, '1', 77.5, 35, l1), stubs.l1);
  // Strompfad einer Leuchte über Relaisausgang Q1 des Miniservers (Kanalkontakt, Zuordnung unten).
  const channel = p.place('kanalkontakt', 235, 110), light = p.place('meldeleuchte', 235, 150), n2 = p.place('n', 235, 185);
  p.wire([channel, '2'], [light, 'X1']);
  p.wire([light, 'X2'], [n2, 'N']);
  p.stub(channel, '1', 235, 80, l1);
  p.about(light, 'Leuchte Eingang', 'Meldeleuchte 230 V', 'Beleuchtung Eingang über Loxone Q1');
  p.text(215, 25, 'Loxone-Kanal im Strompfad');
  channelContact = { doc: p.pageDoc, id: channel };
}
{
  const p = sheet(main, 'Gebäudeautomation');
  const knx = p.part('knx:spannungsversorgung', 117.5, 110), relays = p.part('loxone:relay-extension', 272.5, 110);
  p.text(60, 35, 'KNX und Loxone, Anschlüsse ungeprüft');
  // Speisung vom Hauptschalter über Abbruchstellen.
  p.stub(knx, 'L', 117.5, 55, l1);
  p.stub(knx, 'N', 122.5, 55, neutral);
  p.stub(relays, '+24V', 235, 55, p24);
}
{
  const p = sheet(main, 'Kraftabgänge');
  const [rl1, rl2, , rn, rpe] = p.rails(['L1', 'L2', 'L3', 'N', 'PE'], 35) as [string, string, string, string, string];
  // Jeder Abgang mittig in seinem Pfad; Pole, N und PE auf den festen Plätzen ab Pfadmitte (L1 −5, L2 0, L3 +5, N +10, PE +15 mm).
  // Abgang 1 (Pfad 1): dreipolig über Leitungsschutzschalter auf Klemmen.
  const f3 = p.place('ls-3p', 40, 100);
  p.multi(p.tap(rl1, 35), p.at(f3, '1'), 3);
  const t1 = [35, 40, 45].map((x) => p.clamp(x, 200));
  p.multi(p.at(f3, '2'), p.at(t1[0]!, '1'), 3);
  p.run(p.tap(rn, 50), p.at(p.clamp(50, 200, 'n'), '1'));
  p.run(p.tap(rpe, 55), p.at(p.clamp(55, 200, 'pe'), '1'));
  p.about(f3, 'F Reserve 3L', 'LS C16 3-polig', 'Abgang Steckdose dreiphasig');
  // Abgang 2 (Pfad 3): vierpolig über FI-Schutzschalter auf drei einpolige Abgänge.
  const fi = p.place('fi-4p', 117.5, 100);
  p.multi(p.tap(rl1, 112.5), p.at(fi, '1'), 4);
  p.about(fi, 'FI Steckdosen', 'FI 40 A 30 mA 4-polig', 'Fehlerstromschutz Steckdosen');
  // Der linke Pol geht gerade hinunter, die rechten biegen von rechts her zuerst ab, sonst kreuzen sich die Leitungen.
  [['2', 112.5, 0], ['4', 137.5, 122.5], ['6', 157.5, 117.5]].forEach(([out, x, y], i) => {
    const f = p.place('ls-1p', x as number, 150);
    p.run(p.at(fi, out as string), p.at(f, '1'), y ? [[112.5 + i * 5, y as number], [x as number, y as number]] : []);
    p.run(p.at(f, '2'), p.at(p.clamp(x as number, 200), '1'));
    p.about(f, `Steckdose ${i + 1}`, 'LS C13 1-polig', `Abgang Steckdose ${i + 1}`);
  });
  p.run(p.at(fi, 'N2'), p.at(p.clamp(177.5, 200, 'n'), '1'), [[127.5, 134], [177.5, 134]]);
  p.run(p.tap(rpe, 187.5), p.at(p.clamp(187.5, 200, 'pe'), '1'));
  // Abgang 3 (Pfad 6): Motorschutzschalter.
  const q = p.place('motorschutz-3p', 235, 110);
  p.multi(p.tap(rl1, 230), p.at(q, '1'), 3);
  const t3 = [230, 235, 240].map((x) => p.clamp(x, 200));
  p.multi(p.at(q, '2'), p.at(t3[0]!, '1'), 3);
  p.run(p.tap(rpe, 250), p.at(p.clamp(250, 200, 'pe'), '1'));
  p.about(q, 'Q Pumpe', 'Motorschutzschalter 4–6,3 A', 'Abgang Pumpe');
  // Abgänge 4 und 5 (Pfade 8 und 9): Beleuchtung, einphasig (L 0, N +5, PE +10 mm wie 1P+N).
  [[rl1, 312.5, 'Beleuchtung Halle'], [rl2, 352.5, 'Beleuchtung Aussen']].forEach(([rail, x, purpose]) => {
    const at = x as number, f = p.place('ls-1p', at, 110);
    p.run(p.tap(rail as string, at), p.at(f, '1'));
    p.run(p.at(f, '2'), p.at(p.clamp(at, 200), '1'));
    p.run(p.tap(rn, at + 5), p.at(p.clamp(at + 5, 200, 'n'), '1'));
    p.run(p.tap(rpe, at + 10), p.at(p.clamp(at + 10, 200, 'pe'), '1'));
    p.about(f, purpose as string, 'LS B10 1-polig', `Abgang ${purpose as string}`);
  });
  // Klemmenbezeichnungen abwechselnd in zwei Höhen unter die Klemmen setzen, sonst überdecken sie sich.
  [...S.readPage(p.pageDoc).placements.values()].filter((e) => e.terminalId).sort((a, b) => a.pos[0] - b.pos[0])
    .forEach((e, i) => p.moveTag(e.id, 8, i % 2 ? 11 : 7));
  for (const [x, label] of [[30, 'Steckdose 3L'], [107.5, 'Steckdosen 1 bis 3'], [225, 'Pumpe'], [302.5, 'Beleuchtung']] as const) p.text(x, 225, label);
}
{
  const p = sheet(main, 'Buskomponenten');
  const [rl1, rn] = p.rails(['L1', 'N', 'PE'], 35) as [string, string, string];
  const [plus, zero] = p.rails(['+24V', '0V'], 65) as [string, string];
  const [link1] = p.rails(['LoxLink BU', 'LoxLink WH'], 85) as [string, string];
  const [treeWhite, treeGreen] = p.rails(['Tree WH', 'Tree GN'], 105) as [string, string];
  // Netzteil in Pfad 1, Miniserver in Pfad 3 und Relay Extension in Pfad 7 mittig; der schmale Nano DI Tree rechts daneben.
  const supply = p.place('netzteil', 40, 155), server = p.part('loxone:miniserver-compact', 117.5, 155), relays = p.part('loxone:relay-extension', 272.5, 155), inputs = p.part('loxone:nano-di-tree', 375, 157.5);
  p.run(p.tap(rl1, 40), p.at(supply, 'L'));
  p.run(p.tap(rn, 45), p.at(supply, 'N'));
  p.run(p.at(supply, '+'), p.tap(plus, 55), [[40, 175], [55, 175]]);
  p.run(p.at(supply, '-'), p.tap(zero, 57.5), [[45, 170], [57.5, 170]]);
  p.moveTag(relays, 10, -6);
  p.moveTag(inputs, 7, -6);
  p.multi(p.tap(plus, 90), p.at(server, '+24V'), 2);
  p.multi(p.tap(link1, 100), p.at(server, 'BU'), 2);
  p.run(p.tap(treeGreen, 110), p.at(server, 'GN'));
  p.run(p.tap(treeWhite, 115), p.at(server, 'WH~2'));
  p.multi(p.tap(plus, 235), p.at(relays, '+24V'), 2);
  p.multi(p.tap(link1, 245), p.at(relays, 'BU'), 2);
  p.multi(p.tap(plus, 360), p.at(inputs, '+24V'), 2);
  p.run(p.tap(treeGreen, 370), p.at(inputs, 'GN'));
  p.run(p.tap(treeWhite, 375), p.at(inputs, 'WH'));
  p.about(supply, 'Speisung Bus', 'Netzteil 24 V', 'Versorgung der Buskomponenten');
  // Der Kanalkontakt auf «Steuerung» gehört zum Miniserver und zeigt dessen Relaisausgang Q1.
  const miniserver = S.readPage(p.pageDoc).placements.get(server)!;
  S.setPlain(channelContact.doc, ctx, { kind: 'placements', id: channelContact.id, field: 'deviceId' }, miniserver.deviceId);
  S.setPlain(channelContact.doc, ctx, { kind: 'placements', id: channelContact.id, field: 'locationId' }, main.id);
  S.setChannel(channelContact.doc, ctx, channelContact.id, S.channelsOf(S.readSymbols(index).get(miniserver.symbol)).find((c) => c.label === 'Q1')!);
  p.text(60, 225, 'Beispiel: Anschlüsse und Zuordnung der Busadern sind ungeprüft');
}
const field = cabinet('+S2', 'Feldverteiler');
{
  const p = sheet(field, 'Sensorik');
  const supply = p.place('netzteil', 77.5, 90), sensor = p.place('sensor-3l', 157.5, 130), terminal = p.place('klemme', 162.5, 175);
  p.wire([supply, '+'], [sensor, 'BN'], { number: '21', color: 'BN', mm2: '0.75' });
  p.wire([supply, '-'], [sensor, 'BU'], { number: '22', color: 'BU', mm2: '0.75' });
  p.wire([sensor, 'BK'], [terminal, '1']);
  // Speisung aus dem Hauptschrank und Signal zurück: schrankübergreifende Verweise.
  p.stub(supply, 'L', 77.5, 60, l1);
  p.stub(supply, 'N', 82.5, 60, neutral);
  link(p.stub(terminal, '2', 162.5, 195, p24), { pageId: stubs.signal.pageId, id: stubs.signal.id, doc: stubs.signal.doc });
  p.text(60, 35, 'Versorgung und Näherungsschalter');
  // Zweite Klemme als Brücke zum 0-V-Potenzial, dazu zwei Reserveklemmen.
  const zero = p.place('klemme', 147.5, 175);
  p.wire([sensor, 'BU'], [zero, '1']);
  const strip = S.readPage(p.pageDoc).placements.get(terminal)!.deviceId!;
  for (let i = 0; i < 2; i++) S.createTerminal(field.doc, ctx, { stripId: strip, reserve: true });
  const cable = S.createCable(index, ctx, { tag: '-W1', type: 'Ölflex 5×0.75', cores: 5, crossSection: '0.75' }).id;
  const cores = S.cableCores(S.readIndex(index), cable);
  const assign = (placement: string, pin: string, core: number) => {
    const found = [...S.readPage(p.pageDoc).connections.values()].find((c) => [c.a, c.b].some((e) => 'placement' in e && e.placement === placement && e.pin === pin))!;
    S.setPlain(p.pageDoc, ctx, { kind: 'connections', id: found.id, field: 'coreId' }, cores[core]!.id);
  };
  assign(terminal, '2', 0);
}
// Steuerspannung und Nullleiter der Gleichspannung erhalten ihre Einträge der Tabelle (zweifarbig: 0 V).
for (const [name, code] of [['+24V', 'DBL'], ['0V', 'WS-DBL']] as const) {
  const colorId = S.sortedWireColors(S.readIndex(index)).find((c) => c.code.value === code)!.id;
  for (const potential of S.readIndex(index).potentials.values()) if (potential.name.value === name) S.setPlain(index, ctx, { kind: 'potentials', id: potential.id, field: 'colorId' }, colorId);
}
// Angaben für Deckblatt, Schriftfeld, Legende und Stückliste.
for (const [key, value] of Object.entries({ customer: 'Muster Förderbau AG', projectNumber: '2026-117', creator: 'A. Muster', checker: 'B. Beispiel', date: '30.11.2026', revision: 'A' }))
  S.setSetting(index, ctx, S.fieldSettingKey(key), value);
S.setSetting(index, ctx, 'rev:erstausgabe', { location: null, index: 'A', date: '30.11.2026', text: 'Erstausgabe zur Prüfung', by: 'AM' });
const PURPOSE: Record<string, [string, string, string]> = {
  'basis:ls-3p': ['F1 Förderband', 'LS C16 3-polig', 'Motorabgang Förderband, Hauptstromkreis'],
  'basis:ls-1p': ['F2 Steuerung', 'LS B6 1-polig', 'Steuerspannung Hauptschrank'],
};
const symbols = S.readSymbols(index);
for (const page of docs.pages.values()) for (const p of S.readPage(page).placements.values()) {
  const data = PURPOSE[symbols.get(p.symbol)!.id];
  if (!data || !p.deviceId || !p.locationId) continue;
  // Betriebsmittel mit eigenen Angaben (Kraftabgänge) behalten diese.
  if (S.readDevices(docs.locations.get(p.locationId)!).get(p.deviceId)!.data?.label?.value) continue;
  (['label', 'type', 'purpose'] as const).forEach((field, i) => S.setValue(docs.locations.get(p.locationId!)!, ctx, { kind: 'devices', id: p.deviceId!, field }, data[i]!));
}
fs.writeFileSync('examples/beispiel.voltaro', S.writeProjectFile(docs, 'Beispiel Förderanlage', new Date(Date.UTC(2026, 10, 30))));
console.log('examples/beispiel.voltaro geschrieben');
