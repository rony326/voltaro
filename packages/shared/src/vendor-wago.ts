/**
 * WAGO 750: Controller, KNX-, Ein-/Ausgangs- und Endmodule. Anschlüsse abgelesen aus Datenblättern und Handbüchern von
 * wago.com, abgerufen am 01.12.2026 mit Zustimmung des Auftraggebers. Die Dokumente gehören nicht ins Repo; übernommen
 * sind nur Bezeichnungen. Zu jedem Modul gibt es das Schemasymbol und die Front (`wago-front.ts`).
 *
 * - Ein Symbol je Grundnummer; Varianten mit denselben Klemmen (Temperaturbereich, Voreinstellung) stehen nicht einzeln.
 * - Klemmennummer und Bezeichnung sind zu einem Namen zusammengezogen (`1 DI 1`); im Schema stehen sie in zwei Zeilen,
 *   die Nummer am Rand (Auftraggeber, 10.12.2026, Variante 1), damit beide mit 1,75 mm Platz haben.
 * - Klemmen ohne Bezeichnung und die seitlichen Leistungskontakte entfallen. Das Erdzeichen heisst `Erde`; im Schema steht
 *   dafür das Schutzleiterzeichen (Auftraggeber, 10.12.2026).
 * - Ein Stecker der Controller (SUB-D für RS-232/RS-485, CAN, PROFIBUS) ist ein Anschluss wie eine Netzwerkbuchse, nicht
 *   jeder Kontakt einzeln (Auftraggeber, 10.12.2026): `X3 RS232/RS485` (zwei Zeilen), `X4 CAN`, `X5 DP`. Netzwerkbuchsen
 *   heissen `X1 ETH` statt ETHERNET.
 * - Reine Eingangsmodule (DI, AI) tragen im Schema alle Anschlüsse oben, Ausgangsmodule unten (Auftraggeber, 13.12.2026);
 *   Speisung, Erde und Schirm liegen bei den Ein- bzw. Ausgängen. Module mit Ein- und Ausgängen bleiben unten.
 * - Abgelesen heisst nicht geprüft: Alle Symbole bleiben `unverified`.
 */
import { deviceBox, EARTH_SIGN, lineSize } from './device-box';
import type { SymbolDef } from './symbols';
import { wagoFront, type Clamp, type Face, type FrontSpec } from './wago-front';

const READ = 'nicht gegengeprüft', JOINED = `Klemmennummer und Bezeichnung zusammengezogen, ${READ}`;

/** Zählweise der Klemmen: spaltenweise (links 1 bis 4, rechts 5 bis 8), zeilenweise (links ungerade) oder ohne Nummern. */
type Count = 'cols' | 'rows' | 'none';
/** `lines`: Beschriftung je Anschluss in Zeilen, vom Rand nach innen; ohne Angabe der Name in einer Zeile. */
interface Module extends FrontSpec {
  title: string; top: string[]; bottom: string[]; lines?: { top?: string[][]; bottom?: string[][] }; document: string; note: string;
  /** Zeilen der unteren Anschlüsse, falls sie oben liegen (`inputsOnTop`). */
  raisedLines?: string[][];
  /** Version des Schemasymbols, ohne Angabe 5. */
  version?: number;
}
interface Extra { count?: Count; width?: number; variant?: string; low?: boolean }
type Row = [type: string, title: string, clamps: string, extra?: Extra];

/**
 * Klemmenfeld als Text: Zeilen mit `|`, Spalten mit `,` getrennt, `.` ist eine Klemme ohne Bezeichnung. Eine kürzere
 * Zeile wiederholt ihre letzte Angabe (`24 V` heisst: alle Klemmen der Zeile).
 */
function clampsOf(text: string, count: Count): Clamp[][] {
  const rows = text ? text.split('|').map((row) => row.split(',')) : [];
  const width = Math.max(2, ...rows.map((r) => r.length));
  return rows.map((row, r) => Array.from({ length: width }, (_, c) => {
    const label = row[c] ?? row.at(-1)!;
    const number = count === 'none' ? '' : String(count === 'rows' ? r * width + c + 1 : c * rows.length + r + 1);
    return { number, label: label === '.' ? '' : label };
  }));
}
/** Anschlussnamen in der Reihenfolge der Nummern, ohne Nummern spaltenweise. */
function namesOf(clamps: Clamp[][], count: Count): string[] {
  const ordered = count === 'rows' ? clamps.flat() : (clamps[0] ?? []).flatMap((_, c) => clamps.map((row) => row[c]!));
  return ordered.filter((c) => c.label).map((c) => (c.number ? `${c.number} ${c.label}` : c.label));
}
/** Eine Bezeichnung, die in einer Zeile unter 1,2 mm fiele (`+Sense AO 1`), am ersten Leerzeichen geteilt, in Leserichtung. */
const wrap = (text: string): string[] => { const at = text.indexOf(' '); return at > 0 && lineSize(text) < 120 ? [text.slice(0, at), text.slice(at + 1)] : [text]; };
/**
 * Dazu die Zeilen im Schema, vom Rand nach innen: Klemmennummer, dahinter die Bezeichnung (immer von oben nach unten zu
 * lesen, unten also in umgekehrter Folge); das Erdzeichen als Schutzleiterzeichen.
 */
function linesOf(clamps: Clamp[][], count: Count, side: 'top' | 'bottom' = 'bottom'): string[][] {
  const ordered = count === 'rows' ? clamps.flat() : (clamps[0] ?? []).flatMap((_, c) => clamps.map((row) => row[c]!));
  const label = (text: string) => (side === 'top' ? wrap(text) : wrap(text).reverse());
  return ordered.filter((c) => c.label).map((c) => [...(c.number ? [c.number] : []), ...(c.label === 'Erde' ? [EARTH_SIGN] : label(c.label))]);
}
/** Zeilen eines Anschlusses oben, vom Rand nach unten: Bezeichner des Steckers (`X3`), dahinter die Art, bei `/` auf zwei Zeilen. */
const plugLines = (name: string): string[] => { const [head, ...rest] = name.split(' '); return rest.length && /^X\d+$/.test(head!) ? [head!, ...rest.join(' ').split('/')] : wrap(name); };
const sheet = (type: string, variant: string) => {
  const [series, number] = type.split('/')[0]!.split('-') as [string, string];
  return `Datenblatt WAGO d0${series}${number.padStart(4, '0')}_${variant}_0de.pdf`;
};
function module([type, title, text, { count = 'cols', width, variant = '00000000', low = false } = {}]: Row): Module {
  const clamps = clampsOf(text, count), bottom = namesOf(clamps, count);
  return { type, title, clamps, width: width ?? ((clamps[0]?.length ?? 0) > 2 ? 24 : 12), low, top: [], bottom, lines: { bottom: linesOf(clamps, count) }, raisedLines: linesOf(clamps, count, 'top'), document: sheet(type, variant), note: count === 'none' || !bottom.length ? READ : JOINED };
}
const FLAT_LINES = [['1–20', 'Stecker'], ['21', '24 V'], ['22', '0 V']];
/** Modul mit 20-poligem Flachbandstecker. */
const flat = (type: string, title: string): Module => ({
  ...module([type, title, '']), low: true, plug: true, clamps: [[{ number: '21', label: '24 V' }, { number: '22', label: '0 V' }]],
  bottom: ['Stecker 1–20', '21 24 V', '22 0 V'], lines: { bottom: FLAT_LINES }, raisedLines: FLAT_LINES, note: `Stecker als ein Anschluss, ${JOINED}`,
});
/**
 * Reines Eingangsmodul: alle Anschlüsse oben statt unten, in derselben Reihenfolge und mit denselben Kennungen
 * (Auftraggeber, 13.12.2026). Ein Modul, das auch Ausgänge hat (`DO`, `AO`), und eines ohne Anschlüsse bleiben.
 */
const isOutput = (name: string) => /(^| )[DA]O( |$)/.test(name);
const inputsOnTop = (m: Module): Module => (!m.bottom.length || m.top.length || m.bottom.some(isOutput) ? m
  : { ...m, top: m.bottom, bottom: [], lines: { top: m.raisedLines ?? m.lines?.bottom ?? [] }, version: 6 });

const list = (count: number, row: (n: number) => string) => Array.from({ length: count }, (_, i) => row(i + 1)).join('|');
/** Kanäle links ungerade, rechts gerade. */
const pairs = (prefix: string, count: number) => list(count / 2, (n) => `${prefix} ${2 * n - 1},${prefix} ${2 * n}`);
const none: Extra = { count: 'none' }, oddEven: Extra = { count: 'rows' };

// Häufige Klemmenbilder.
const two = (signal: string, second: string, third: string, last: string) => `${signal} 1,${signal} 2|${second}|${third}|${last}`;
const four = (signal: string, second: string, third: string) => two(signal, second, third, `${signal} 3,${signal} 4`);
const channels = (signal: string, common: string) => `${signal} 1,${signal} 2|${common}|${signal} 3,${signal} 4|${common}`;
const differential = (third: string) => `+AI 1,+AI 2|-AI 1,-AI 2|${third}|Schirm`;
const supplied = two('AI', '24 V', '0 V', 'Schirm'), sensorFed = two('AI', 'UV 1,UV 2', '0 V', 'Schirm');
const resistors = '+AI 1,+AI 2|-AI 1,-AI 2|+AI 3,+AI 4|-AI 3,-AI 4';
const thermo = list(8, (n) => `+TC ${n},-TC ${n}`);
const threeWire = 'DI 1,DI 3|+|-|+|-|DI 2,DI 4|+|-';
const powerMeter = 'L1,IL1|L2,IL2|L3,IL3|N,IN';
const FEED = '24 V,0 V|+|-|Erde';

const rows = (...list: Row[]) => list.map(module);

const DI = [
  ...rows(
    ['750-400', '2DI 24V DC 3,0ms', two('DI', '24 V', '0 V', 'Erde')],
    ['750-401', '2DI 24V DC 0,2ms', two('DI', '24 V', '0 V', 'Erde')],
    ['750-402', '4DI 24V DC 3,0ms', four('DI', '24 V', '0 V')],
    ['750-403', '4DI 24V DC 0,2ms', four('DI', '24 V', '0 V')],
    ['750-404', 'Vor-/Rückwärtszähler', 'U/D,CLOCK|24 V|0 V|DO 1,DO 2'],
    ['750-405', '2DI 230V AC', two('DI', '230 V', 'N', 'Erde')],
    ['750-406', '2DI 120V AC', two('DI', '120 V', 'N', 'Erde')],
    ['750-407', '2DI 220V DC', two('DI', '220 V', '0 V', 'Erde')],
    ['750-408', '4DI 24V DC 3,0ms negativ', four('DI', '24 V', '0 V')],
    ['750-409', '4DI 24V DC 0,2ms negativ', four('DI', '24 V', '0 V')],
    ['750-410', '2DI 24V DC 3,0ms Initiator', two('DI', '24 V', '0 V', 'Erde')],
    ['750-411', '2DI 24V DC 0,2ms Initiator', two('DI', '24 V', '0 V', 'Erde')],
    ['750-412', '2DI 48V DC', two('DI', '48 V', '0 V', 'Erde')],
    ['750-414', '4DI 5V DC', four('DI', '5 V', '0 V')],
    ['750-415', '4DI 24V AC/DC', 'DI 1,DI 2|DI 1,DI 2|DI 3,DI 4|DI 3,DI 4'],
    ['750-418', '2DI 24V DC Diagnose Quittierung', two('DI', '24 V', '0 V', 'UV 1,UV 2')],
    ['750-421', '2DI 24V DC Diagnose', two('DI', '24 V', '0 V', 'UV 1,UV 2')],
    ['750-422', '4DI 24V DC Impulsverlängerung', four('DI', '24 V', '0 V')],
    ['750-423', '4DI 24V AC/DC', four('DI', '24 V', '0 V')],
    ['750-424', '2DI 24V DC Einbruchsmeldung', two('DI', '24 V', '0 V', 'Erde')],
    ['750-425', '2DI NAMUR', two('DI', '24 V', '0 V', 'UV 1,UV 2')],
    ['750-427', '2DI 110V DC', two('DI', '110 V', '0 V', 'DI 1,DI 2')],
    ['750-428', '4DI 42V AC/DC', 'DI 1,DI 2|DI 1,DI 2|DI 3,DI 4|DI 3,DI 4'],
    ['750-430', '8DI 24V DC 3,0ms', pairs('DI', 8)],
    ['750-431', '8DI 24V DC 0,2ms', pairs('DI', 8)],
    ['750-432', '4DI 24V DC 3,0ms 2-Leiter', four('DI', '24 V', '24 V')],
    ['750-433', '4DI 24V DC 0,2ms 2-Leiter', four('DI', '24 V', '24 V')],
    ['750-435', '1DI NAMUR Ex i', 'DI,.|.|.|UV,.', none],
    ['750-436', '8DI 24V DC 3,0ms negativ', pairs('DI', 8)],
    ['750-437', '8DI 24V DC 0,2ms negativ', pairs('DI', 8)],
    ['750-438', '2DI NAMUR Ex i', two('DI', '.', '.', 'UV 1,UV 2'), none],
    ['750-439', '8DI NAMUR Ex i', 'DI 1,DI 2,DI 5,DI 6|0 V|0 V|DI 3,DI 4,DI 7,DI 8', none],
  ),
  flat('750-1400', '16DI 24V DC Flachband'),
  flat('750-1402', '16DI 24V DC Flachband negativ'),
  ...rows(
    ['750-1405', '16DI 24V DC 3,0ms', pairs('DI', 16), oddEven],
    ['750-1406', '16DI 24V DC 0,2ms', pairs('DI', 16), oddEven],
    ['750-1407', '16DI 24V DC 3,0ms negativ', pairs('DI', 16), oddEven],
    ['750-1415', '8DI 24V DC 3,0ms 2-Leiter', list(8, (n) => `DI ${n},24 V`)],
    ['750-1416', '8DI 24V DC 0,2ms 2-Leiter', list(8, (n) => `DI ${n},24 V`)],
    ['750-1417', '8DI 24V DC 3,0ms negativ 2-Leiter', list(8, (n) => `DI ${n},0 V`)],
    ['750-1418', '8DI 24V DC 0,2ms negativ 2-Leiter', list(8, (n) => `DI ${n},0 V`)],
    ['750-1420', '4DI 24V DC 3,0ms 3-Leiter', threeWire],
    ['750-1421', '4DI 24V DC 0,2ms 3-Leiter', threeWire],
    ['750-1422', '4DI 24V DC 3,0ms negativ 3-Leiter', threeWire],
    ['750-1423', '4DI 24V DC 0,2ms negativ 3-Leiter', threeWire],
    ['750-1425', '8DI PTC', list(8, (n) => `${n}T1,${n}T2`)],
  ),
];

const DO = [
  ...rows(
    ['750-501', '2DO 24V DC 0,5A', two('DO', '24 V', '0 V', 'Erde')],
    ['750-502', '2DO 24V DC 2,0A', two('DO', '24 V', '0 V', 'Erde')],
    ['750-504', '4DO 24V DC 0,5A', four('DO', '24 V', '0 V')],
    ['750-506', '2DO 24V DC 0,5A Diagnose', two('DO', '24 V', '0 V', 'Erde')],
    ['750-507', '2DO 24V DC 2,0A Diagnose', two('DO', '24 V', '0 V', 'Erde')],
    ['750-508', '2DO 24V DC 2,0A Diagnose', two('DO', '24 V', '0 V', 'Erde')],
    ['750-508/020-001', '2DO 24V DC 2,0A 30k Diagnose', two('DO', '24 V', '0 V', '.'), { variant: '00200001' }],
    ['750-509', '2DO 250V AC 0,3A SSR', two('DO', '230 V', 'N', 'Erde')],
    ['750-511', '2DO 24V DC 0,1A Pulsweite', two('DO', '24 V', '0 V', 'Erde')],
    // Am Blatt «AC 230 V / DC 30 V», auf dem Schild L.
    ['750-512', '2DO 230V AC 2,0A Relais', two('DO', 'L', 'N', 'Erde')],
    ['750-513', '2DO 230V AC 2,0A Relais potentialfrei', '14,24|13,23|.|Erde', none],
    ['750-514', '2DO 125V AC 0,5A Wechsler', '14,24|11,21|12,22|Erde', none],
    ['750-515', '4DO 250V AC 2,0A Relais', '13,14|23,24|33,34|43,44', none],
    ['750-516', '4DO 24V DC 0,5A negativ', four('DO', '24 V', '0 V')],
    ['750-517', '2DO 230V AC 1,0A Wechsler', '14,24|11,21|12,22|.', none],
    ['750-519', '4DO 5V DC', four('DO', '5 V', '0 V')],
    ['750-522', '2DO 230V AC 3,0A SSR', 'DO 1,DO 1,DO 2,DO 2|230 V|N|Erde', none],
    ['750-523', '1DO 230V AC 16A Relais', 'DO,DO,L,L', { count: 'rows', low: true }],
    ['750-527', '4DO 30V AC/DC 2,0A SSR', four('DO', '0 V', '0 V'), none],
    ['750-528', '4DO 30V AC/DC 2,0A SSR potentialfrei', 'DO 1.1,DO 2.1|DO 1.2,DO 2.2|DO 3.1,DO 4.1|DO 3.2,DO 4.2', none],
    ['750-530', '8DO 24V DC 0,5A', pairs('DO', 8)],
    ['750-531', '4DO 24V DC 0,5A 2-Leiter', four('DO', '0 V', '0 V')],
    ['750-532', '4DO 24V DC 0,5A Diagnose', four('DO', '0 V', '0 V')],
    ['750-534', '8DO 5V DC (14V)', pairs('DO', 8)],
    ['750-535', '2DO 24V DC Ex i', two('DO', '.', '0 V', '.'), none],
    ['750-536', '8DO 24V DC 0,5A negativ', pairs('DO', 8)],
    ['750-537', '8DO 24V DC 0,5A Diagnose', pairs('DO', 8)],
    ['750-538', '2DO Relais Ex i', '14,24|11,21|12,22|.', none],
    ['750-539', '4DO 24V DC Ventile Ex i', 'DO 1,.,DO 2,.|0 V,.,0 V,.|0 V,.,0 V,.|DO 3,.,DO 4,.', none],
  ),
  flat('750-1500', '16DO 24V DC Flachband'),
  flat('750-1501', '16DO 24V DC Flachband negativ'),
  flat('750-1502', '8DI 8DO 24V DC Flachband'),
  ...rows(
    ['750-1504', '16DO 24V DC 0,5A', pairs('DO', 16), oddEven],
    ['750-1505', '16DO 24V DC 0,5A negativ', pairs('DO', 16), oddEven],
    ['750-1506', '8DI 8DO 24V DC 0,5A', `${pairs('DI', 8)}|${pairs('DO', 8)}`, oddEven],
    ['750-1515', '8DO 24V DC 0,5A 2-Leiter', list(8, (n) => `DO ${n},0 V`)],
    ['750-1516', '8DO 24V DC 0,5A negativ 2-Leiter', list(8, (n) => `DO ${n},24 V`)],
  ),
];

const AI = rows(
  ['750-450', '4AI RTD', list(4, (n) => `+R${n},-R${n}|+R${n}L,-R${n}L`)],
  ['750-451', '8AI RTD', list(8, (n) => `+R${n},-R${n}`)],
  ['750-452', '2AI 0-20mA Differenz', differential('Masse')],
  ['750-453', '4AI 0-20mA S.E.', channels('AI', 'Masse')],
  ['750-454', '2AI 4-20mA Differenz', differential('Masse')],
  ['750-455', '4AI 4-20mA S.E.', channels('AI', 'Masse')],
  ['750-455/020-000', '4AI 4-20mA S.E. 4x24V', channels('AI', '24 V'), { variant: '00200000' }],
  ['750-456', '2AI ±10V DC Differenz', differential('Masse')],
  ['750-457', '4AI ±10V DC S.E.', channels('AI', 'Masse')],
  ['750-458', '8AI Thermo', thermo],
  ['750-459', '4AI 0-10V DC S.E.', channels('AI', 'Masse')],
  ['750-460', '4AI Pt100/RTD', '+R 1,+R 2|-R 1,-R 2|+R 3,+R 4|-R 3,-R 4'],
  ['750-461', '2AI Pt100/RTD', '+R 1,+R 2|RL 1,RL 2|-R 1,-R 2|Schirm'],
  ['750-463', '4AI RTD', resistors],
  ['750-464', '2/4AI RTD', resistors],
  ['750-465', '2AI 0-20mA S.E.', supplied],
  ['750-466', '2AI 4-20mA S.E.', supplied],
  ['750-467', '2AI 0-10V DC S.E.', two('AI', '.', 'Masse', 'Schirm')],
  ['750-468', '4AI 0-10V DC S.E.', 'AI 1,AI 2|AI 3,AI 4|Masse|Schirm'],
  ['750-469', '2AI Thermoelement', '+TC 1,+TC 2|-TC 1,-TC 2|Masse|Schirm'],
  ['750-470', '2AI 0-20mA S.E. kurzschlussfest', sensorFed],
  ['750-471', '4AI U/I Differenz', list(4, (n) => `+AI ${n},-AI ${n}`)],
  ['750-472', '2AI 0-20mA 16 Bit S.E.', supplied],
  ['750-473', '2AI 4-20mA S.E. kurzschlussfest', sensorFed],
  ['750-474', '2AI 4-20mA 16 Bit S.E.', supplied],
  ['750-475', '2AI 0-1A AC/DC Differenz', differential('.')],
  ['750-476', '2AI ±10V DC 16 Bit S.E.', supplied],
  ['750-477', '2AI 0-10V AC/DC Differenz', differential('.')],
  ['750-478', '2AI 0-10V DC 16 Bit S.E.', supplied],
  ['750-479', '2AI ±10V DC Differenzmessung', differential('.')],
  ['750-480', '2AI 0-20mA Differenzmessung', differential('.')],
  ['750-481/003-000', '2AI RTD Ex i', '+R 1,+R 2,.,.|.|RL 1,RL 2,.,.|-R 1,-R 2,Schirm,Schirm', { ...none, variant: '00030000' }],
  ['750-482', '2AI 4-20mA HART', 'HART 1 -,HART 2 -|HART 1 +,HART 2 +|.|Schirm'],
  ['750-482/000-001', '2AI 4-20mA HART NAMUR NE43', '+HART 1,+HART 2,.,.|.|-HART 1,-HART 2,.,.|Schirm,Schirm,.,.', { variant: '00000001' }],
  ['750-483', '2AI 0-30V DC Differenzmessung', differential('.')],
  ['750-486', '4AI 0/4-20mA Ex i', 'UV 1,UV 2,UV 3,UV 4|0 V|AI 1,AI 2,AI 3,AI 4|Schirm', none],
  ['750-487/003-000', '2AI TC Ex i', '+TC 1,+TC 2,.,.|.|-TC 1,-TC 2,.,.|Masse,Masse,Schirm,Schirm', { ...none, variant: '00030000' }],
  ['750-489', '4AI RTD/TC Ex i', '+E1,-E1,+E3,-E3|+I1,-I1,+I3,-I3|+I2,-I2,+I4,-I4|+E2,-E2,+E4,-E4', none],
  ['750-491', '1AI DMS', '+UD,+Uref|-UD,-Uref|-UV,+UV|Schirm'],
  ['750-492', '2AI 4-20mA Differenzmessung', differential('.')],
  ['750-493', '3-Phasen-Leistungsmessung 1A', powerMeter],
  ['750-494', '3-Phasen-Leistungsmessung 480V', powerMeter],
  ['750-495', '3-Phasen-Leistungsmessung 690V', 'L1,.,I1+,I1-|L2,.,I2+,I2-|L3,.,I3+,I3-|N,.,IN+,IN-', none],
  ['750-496', '8AI 0/4-20mA', list(8, (n) => `AI ${n},24 V`)],
  ['750-497', '8AI 0-10V/±10V DC', list(8, (n) => `AI ${n},M`)],
  ['750-498', '8AI Thermo einstellbar', thermo],
  ['750-1491', '2AI DMS', '+Ud 1,+Uref 1|-Ud 1,-Uref 1|-UV 1,+UV 1|Schirm 1|+Ud 2,+Uref 2|-Ud 2,-Uref 2|-UV 2,+UV 2|Schirm 2', none],
);

const senseOutputs = '+AO 1,+AO 2|+Sense AO 1,+Sense AO 2|-Sense AO 1,-Sense AO 2|Masse';
const exOutputs = 'AO 1,AO 2,.,.|.|0 V,0 V,.,.|Schirm,Schirm,.,.';
const AO = rows(
  ['750-550', '2AO 0-10V DC', two('AO', '.', 'Masse', 'Schirm')],
  ['750-552', '2AO 0-20mA', two('AO', '24 V', '0 V', 'Schirm')],
  ['750-553', '4AO 0-20mA', channels('AO', '0 V')],
  ['750-554', '2AO 4-20mA', two('AO', '24 V', '0 V', 'Schirm')],
  ['750-555', '4AO 4-20mA', channels('AO', '0 V')],
  ['750-556', '2AO ±10V DC', two('AO', '.', 'Masse', 'Schirm')],
  ['750-557', '4AO ±10V DC', channels('AO', 'Masse')],
  ['750-559', '4AO 0-10V DC', channels('AO', 'Masse')],
  ['750-560', '2AO 0-10V DC 10 Bit 10mA', two('AO', '24 V', '0 V', 'Schirm')],
  ['750-562', '2AO 0/±10V DC 16 Bit', senseOutputs],
  ['750-563', '2AO 0/4-20mA 6-18V DC', senseOutputs],
  ['750-564', '4AO U/I', list(4, (n) => `+AO ${n},-AO ${n}|+S ${n},-S ${n}`)],
  ['750-585', '2AO 0-20mA Ex i', exOutputs, none],
  ['750-586', '2AO 0-20mA Ex i', exOutputs, none],
  ['750-597', '8AO 0-10V/±10V DC', list(8, (n) => `AO ${n},M`)],
);

// ---------------------------------------------------------------- Controller
const ETH = ['X1', 'X2'], ETH2 = ['X11', 'X12'];
/**
 * `plugs`: SUB-D-Stecker mit dem Namen der Front, in deren Reihenfolge (von links); im Schema je ein Anschluss in der
 * Reihenfolge der Steckernummern, der serielle mit `serial` ausgeschrieben. `pins`: weitere Anschlüsse oben (Antenne, USB).
 */
interface Pfc { width: number; plugs?: string[]; serial?: string; pins?: string[]; jacks?: string[]; upper?: string[]; eco?: boolean; manual?: string; /** Breite nicht im Handbuch. */ guess?: boolean }
/** Anzeigen und Zusätze der erhobenen Front je Typ, abgelesen aus den Abbildungen «Ansicht» der Handbücher. */
function faceOf(type: string, plugs: string[], pins: string[]): Face {
  const nr = Number(type.slice(4)), states = ['SYS', 'RUN', 'I/O', 'MS', 'NS'], users = ['U6', 'U5', 'U4', 'U3', 'U2', 'U1'];
  // PFC100: eine Spalte, microSD; ohne serielle Schnittstelle sitzt dort der Adressschalter.
  if (nr < 8200) return { left: [], right: [...states, 'USR'], card: 'µSD', dip: !plugs.length };
  const extras = { usb: pins.includes('X6 USB') };
  if (nr === 8207) return { left: ['#5', '#4', '#3', '#2', '#1', 'NET'], right: [...states, 'USR'], card: 'SD', modem: true };
  if (nr === 8217) return { left: ['#4', '#3', '#2', '#1', 'WDS', 'NET'], right: [...states, 'USR'], card: 'SD', modem: true };
  const profibus = [8206, 8208, 8215, 8216].includes(nr);
  return { left: profibus ? ['BF', 'DIA', 'U4', 'U3', 'U2', 'U1'] : users, right: [...states, profibus || [8203, 8204, 8213, 8214].includes(nr) ? 'CAN' : 'U7'], card: 'SD', ...extras };
}

function pfc(type: string, title: string, { width, plugs = [], serial = 'RS232/RS485', pins = [], jacks = ETH, upper = [], eco, manual = 'xxxxxxxx', guess }: Pfc): Module {
  const count = eco ? 'rows' : 'cols', clamps = clampsOf(eco ? '24 V,0 V' : FEED, count);
  const notes = [...(plugs.length ? ['Stecker als ein Anschluss, Steckernamen eigen'] : []), ...(guess ? ['Frontbreite angenommen'] : []), JOINED];
  const top = [...[...upper, ...jacks].map((n) => `${n} ETH`), ...[...plugs].sort().map((p) => (p === 'X3 RS' ? `X3 ${serial}` : p)), ...pins];
  return {
    type, title, width, clamps, controller: { plugs, jacks, upper }, face: faceOf(type, plugs, pins),
    top, bottom: namesOf(clamps, count), lines: { top: top.map(plugLines), bottom: linesOf(clamps, count) },
    document: `Handbuch WAGO m0${type.replace('-', '')}_${manual}_0de.pdf`, note: notes.join(', '),
  };
}
const single = '00000000';
const PFC = [
  pfc('750-8100', 'PFC100 2ETH ECO', { width: 49.5, eco: true, manual: single }),
  pfc('750-8101', 'PFC100 2ETH', { width: 61.5 }),
  pfc('750-8102', 'PFC100 2ETH RS', { width: 61.5, plugs: ['X3 RS'] }),
  pfc('750-8110', 'PFC100 G2 2ETH ECO', { width: 49.5, eco: true, manual: single, guess: true }),
  pfc('750-8111', 'PFC100 G2 2ETH', { width: 61.5, manual: single, guess: true }),
  pfc('750-8112', 'PFC100 G2 2ETH RS', { width: 61.5, plugs: ['X3 RS'], guess: true }),
  pfc('750-8202', 'PFC200 2ETH RS', { width: 78.6, plugs: ['X3 RS'] }),
  pfc('750-8203', 'PFC200 2ETH CAN', { width: 78.6, plugs: ['X4 CAN'] }),
  pfc('750-8204', 'PFC200 2ETH RS CAN', { width: 112, plugs: ['X4 CAN', 'X3 RS'] }),
  pfc('750-8206', 'PFC200 2ETH RS CAN DPS', { width: 112, plugs: ['X5 DP', 'X4 CAN', 'X3 RS'] }),
  pfc('750-8207', 'PFC200 2ETH RS 3G', { width: 102.5, plugs: ['X3 RS'], pins: ['ANT'] }),
  pfc('750-8208', 'PFC200 2ETH RS CAN DPM', { width: 112, plugs: ['X5 DP', 'X4 CAN', 'X3 RS'] }),
  pfc('750-8210', 'PFC200 G2 4ETH', { width: 78.6, upper: ETH, jacks: ETH2, guess: true }),
  // X1 und X2 sind SFP-Schächte.
  pfc('750-8211', 'PFC200 G2 2ETH 2SFP', { width: 78.6, upper: ETH, jacks: ETH2, manual: single, guess: true }),
  pfc('750-8212', 'PFC200 G2 2ETH RS', { width: 78.6, plugs: ['X3 RS'], guess: true }),
  pfc('750-8213', 'PFC200 G2 2ETH CAN', { width: 78.6, plugs: ['X4 CAN'], manual: single, guess: true }),
  pfc('750-8214', 'PFC200 G2 2ETH RS CAN', { width: 112, plugs: ['X4 CAN', 'X3 RS'], manual: single, guess: true }),
  pfc('750-8215', 'PFC200 G2 4ETH CAN USB', { width: 112, plugs: ['X4 CAN'], upper: ETH, jacks: ETH2, pins: ['X6 USB'], manual: single, guess: true }),
  pfc('750-8216', 'PFC200 G2 2ETH RS CAN DPS', { width: 112, plugs: ['X5 DP', 'X4 CAN', 'X3 RS'], guess: true }),
  pfc('750-8217', 'PFC200 G2 2ETH RS 4G', { width: 102.5, plugs: ['X3 RS'], pins: ['ANT'], guess: true }),
  pfc('750-8302', 'PFC300 2ETH RS485', { width: 78.6, plugs: ['X3 RS'], serial: 'RS485', manual: single, guess: true }),
];

/** Einspeisung ohne Klemmennummern im Blatt, Netzwerkbuchsen oben im Schema. */
const coupler = (type: string, title: string, width: number, top: string[], jacks: string[]): Module => {
  const m = module([type, title, FEED, { ...none, width }]);
  return { ...m, top, lines: { ...m.lines, top: top.map(plugLines) }, controller: { plugs: [], jacks } };
};
const KNX = [
  // Das Blatt nennt beide Buchsen nur RJ-45.
  { ...coupler('750-849', 'Controller KNX IP', 51, ['RJ-45 1', 'RJ-45 2'], ['1', '2']), note: `Buchsennamen eigen, ${READ}` },
  coupler('750-889', 'Controller KNX IP', 62, ETH, ETH),
  ...rows(['753-646', 'KNX/EIB/TP1-Klemme', '.|Prog|+KNX|-KNX']),
];
const END = [
  ...rows(['750-600', 'Busendklemme', ''], ['750-600/000-001', 'Endmodul mit Potentialgruppe', '1,5|2,6|3,7|4,8', { ...none, variant: '00000001' }]),
  { ...module(['750-627', 'Endklemme Busverlängerung', '', { width: 24 }]), top: ['RJ-45'], controller: { plugs: [], jacks: ['RJ-45'] } },
  coupler('750-628', 'Kopplerklemme Busverlängerung', 25, ['Input', 'Output'], ['IN', 'OUT']),
];

const GROUPS: [string, Module[]][] = [['PFC', PFC], ['KNX', KNX], ['DI', DI.map(inputsOnTop)], ['DO', DO], ['AI', AI.map(inputsOnTop)], ['AO', AO], ['Endmodule', END]];
const MODULES = GROUPS.flatMap(([group, modules]) => modules.map((m) => ({
  m, category: `WAGO ${group}`, slug: m.type.replace('/', '-'), name: `WAGO ${m.type} ${m.title}`, source: `${m.document}, abgerufen 01.12.2026: ${m.note}`,
})));

export const WAGO_LIBRARY: SymbolDef[] = [
  ...MODULES.map(({ m, category, slug, name, source }) => deviceBox({ id: `wago:${slug}`, name, category, letter: 'K', top: m.top, bottom: m.bottom, lines: m.lines ?? {}, source, version: m.version ?? 5 })),
  ...MODULES.map(({ m, category, slug, name, source }) => wagoFront({ id: `wago-view:${slug}`, name, category: `Front ${category}`, letter: 'K', source }, m)),
];
