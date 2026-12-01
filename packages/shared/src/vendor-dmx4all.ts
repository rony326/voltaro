/**
 * DMX4ALL-Geräte, Anschlüsse abgelesen aus den deutschen Handbüchern, die der Auftraggeber bereitgestellt hat
 * (www.dmx4all.de, abgerufen am 30.11.2026). Die Handbücher gehören nicht ins Repo; übernommen sind nur Bezeichnungen.
 *
 * - Anschlussnamen wie im Anschlussbild, Steckbuchsen als ein Anschluss. Klemmen ohne Beschriftung und NC entfallen.
 * - Liegen DMX IN und DMX OUT an denselben Klemmen, stehen sie einmal.
 * - Eigene Namen, in der Quelle vermerkt: Vorsätze mehrerer DMX-Gruppen (`IN`, `THRU`, `OUT1`) und Relaisklemmen
 *   (`1.1`, `1.2`, beim Wechsler `1.3`), die im Bild nur Nummer und Kontaktzeichen tragen.
 * - Abgelesen heisst nicht geprüft: Alle Symbole bleiben `unverified`.
 */
import { deviceBox, type BoxInput } from './device-box';
import type { SymbolDef } from './symbols';

const READ = 'Anschlussbild abgelesen, nicht gegengeprüft';
const own = (what: string) => `${what}: eigene Namen, ${READ}`;
const NONE = 'ohne Anschlussangaben, ungeprüft';
const GROUPS = own('Vorsätze der DMX-Gruppen');
const CONTACTS = own('Relaisklemmen');

type Sides = Pick<BoxInput, 'top' | 'bottom' | 'left' | 'right'>;
/** Kennung, Name, Handbuch (ohne `_german.pdf`), Ausgabe, Anschlüsse, Vermerk. */
type Row = [slug: string, name: string, manual: string, date: string, pins?: Sides, note?: string, letter?: string];

const group = (category: string, rows: Row[]): SymbolDef[] => rows.map(([id, name, manual, date, pins, note, letter]) => deviceBox({
  id: `dmx4all:${id}`, name: `DMX4ALL ${name}`, category: `DMX4ALL ${category}`, letter: letter ?? 'K', ...pins,
  source: manual ? `Datenblatt DMX4ALL ${manual}_german, ${date}, abgerufen 30.11.2026: ${note ?? (pins ? READ : NONE)}` : `Datenblatt fehlt: ${NONE}`,
}));

const numbered = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);
const prefixed = (name: string, pins: string[]) => pins.map((p) => `${name} ${p}`);
const DMX = ['DMX+', 'DMX-', 'GND'];
const SWAPPED = ['GND', 'DMX-', 'DMX+'];
const POWER = ['GND', 'V+'];
const contacts = (count: number) => numbered('', count).flatMap((n) => [`${n}.1`, `${n}.2`]);
const gndOut = (count: number) => numbered('OUT', count).flatMap((o) => ['GND', o]);
const outs = (count: number) => numbered('OUT', count).flatMap((o) => prefixed(o, SWAPPED));

const X9: Sides = { top: [...POWER, 'CTRL', ...DMX], bottom: gndOut(9) };
const CC4 = numbered('OUT', 4).flatMap((o) => [`${o}-`, `${o}-`, `${o}+`, `${o}+`]);
const ARTNET4: Sides = { left: ['Ethernet', 'GND', 'V+'], right: ['OUT4', 'OUT3', 'OUT2', 'OUT1', 'V+'] };
/** Je Gruppe R, G, B und zweimal + am 10-poligen Stecker. */
const rgbGroups = (from: number) => Array.from({ length: 8 }, (_, i) => prefixed(String(from + i), ['R', 'G', 'B', '+', '+'])).flat();
const PX2: Sides = { top: ['Ethernet'], bottom: ['8-24V', 'GND', 'CTRL +', 'CTRL -', 'GND', 'D1', 'C1', 'V1', 'GND', 'D2', 'C2', 'V2'] };
const RELAY8: Sides = { top: [...POWER, ...DMX], bottom: contacts(8) };
const ANALOG4 = ['GND/0V', ...numbered('ANALOG', 4), 'GND/0V'];
const STAGE: Sides = { top: ['USB / POWER 5V', 'Ethernet'], bottom: SWAPPED };
const PLAYER_X: Sides = { top: ['GND', '8-24V', 'Ethernet', ...prefixed('DMX2', DMX), ...prefixed('DMX1', DMX)], bottom: [...numbered('IN', 8), 'GND'] };
const SPLITTER6: Sides = { top: ['GND', '8-24V', ...prefixed('IN', DMX), ...prefixed('THRU', DMX)], bottom: outs(6) };
const SPLITTER4_RDM: Sides = { top: ['GND', '8-24V', ...prefixed('IN', DMX)], bottom: outs(4) };
const TWI = ['+5V', 'GND', 'SDA', 'SCL'];

export const DMX4ALL_LIBRARY: SymbolDef[] = [
  ...group('LED-Dimmer', [
    ['artnet-led-dimmer-4-mk2', 'ArtNet-LED-Dimmer 4 MK2', 'artnet_led_dimmer_4_mk2', '28.01.2022', ARTNET4],
    ['artnet-led-dimmer-4-mk2-plus', 'ArtNet-LED-Dimmer 4+ MK2', 'artnet_led_dimmer_4_mk2_plus', '28.01.2022', ARTNET4],
    ['artnet-led-dimmer-6', 'ArtNet-LED-Dimmer 6', 'artnet_led_dimmer_6', '16.08.2022', { top: [...POWER, 'Ethernet', 'IN1', 'IN2', 'GND'], bottom: gndOut(6) }],
    ['artnet-led-dimmer-cc4', 'ArtNet-LED-Dimmer CC4', 'artnet_led_dimmer_cc4', '30.11.2018', { top: [...POWER, 'Ethernet', ...SWAPPED], bottom: CC4 }],
    ['dmx-led-dimmer-16xrgb', 'DMX-LED-Dimmer 16xRGB', 'dmx_led_dimmer_16rgb', '15.07.2015', { top: ['V+', 'GND', ...prefixed('IN', SWAPPED), ...prefixed('OUT', SWAPPED), ...prefixed('IR', ['DATA', 'GND', '5V'])], left: rgbGroups(1), right: rgbGroups(9) }, own('Gruppennummern und Vorsätze')],
    ['dmx-led-dimmer-4', 'DMX-LED-Dimmer 4', 'dmx_led_dimmer_4', '10.02.2021', { left: [...SWAPPED, ...POWER], right: ['W (-)', 'B (-)', 'G (-)', 'R (-)', 'V+ (+)'] }],
    ['dmx-led-dimmer-bb4-mk2', 'DMX-LED-Dimmer BB4 MK2', 'dmx_led_dimmer_bb4_mk2', '01.04.2021', { bottom: ['VIN 8-24V', 'GND', 'GND', ...numbered('LED', 4).flatMap((l) => [`${l}+`, `${l}-`]), 'DMX-', 'DMX+', 'GND'] }],
    ['dmx-led-dimmer-cc1', 'DMX-LED-Dimmer CC1', 'dmx_led_dimmer_cc1', '16.05.2024', { top: SWAPPED, bottom: ['8-48V', 'GND', 'OUT-', 'OUT+'] }],
    ['dmx-led-dimmer-cc4', 'DMX-LED-Dimmer CC4', 'dmx_led_dimmer_cc4', '16.05.2024', { top: [...POWER, ...SWAPPED], bottom: CC4 }],
    ['dmx-led-dimmer-maxirgb-rdm', 'DMX-LED-Dimmer MaxiRGB RDM', 'dmx_led_dimmer_maxirgb_rdm', '23.07.2026', { left: [...DMX, ...POWER], right: ['B (-)', 'G (-)', 'R (-)', 'V (+)'] }],
    ['dmx-led-dimmer-x9', 'DMX-LED-Dimmer X9', 'dmx_led_dimmer_x9', '07.08.2025', X9],
    ['dmx-led-dimmer-x9hr', 'DMX-LED-Dimmer X9HR', 'dmx_led_dimmer_x9hr', '05.08.2025', X9],
    ['dmx-led-dimmer-x9hr-plus', 'DMX-LED-Dimmer X9HR+', 'dmx_led_dimmer_x9hr_plus', '16.03.2022', X9],
    ['dmx-led-dimmer-x9hrx', 'DMX-LED-Dimmer X9HRX', 'dmx_led_dimmer_x9hrx', '06.11.2024', X9],
    ['dmx-led-dimmer-x9hrx-plus', 'DMX-LED-Dimmer X9HRX+', 'dmx_led_dimmer_x9hrx_plus', '20.11.2024', X9],
    ['dmx-led-dimmer-xs3', 'DMX-LED-Dimmer XS3', 'dmx_led_dimmer_xs3', '24.06.2022', { left: ['GND', 'DMX+', 'DMX-', '12V +', '12V -'], right: ['OUT1', 'OUT2', 'OUT3', 'V+'] }, own('Anschlüsse der 12-V-Versorgung')],
    // Die Liste im Blatt nennt an Pin 7 PWM8 und lässt Pin 8 aus.
    ['dmx-pwm-8', 'DMX-PWM 8', 'dmx_pwm8', '05.08.2026', { left: [...DMX, ...POWER], right: [...numbered('PWM', 6), 'PWM8', '0V', '5V'] }, `Belegung im Blatt lückenhaft (Pin 7 und 8), ${READ}`],
  ]),
  ...group('Pixel', [
    ['artnet-multi-pixxcontrol', 'ArtNet Multi PixxControl', 'artnet_multi_pixxcontrol', '28.11.2018', { top: ['POWER 5V', 'Ethernet'], bottom: ['CLK', 'GND', 'DATA'] }],
    ['artnet-pixxcontrol-px1', 'ArtNet PixxControl PX1', 'artnet_pixxcontrol_px1', '16.02.2023', { top: ['Ethernet'], bottom: ['8-24V', 'GND', 'GND', 'DATA', 'CLK'] }],
    ['artnet-pixxcontrol-px2', 'ArtNet PixxControl PX2', 'artnet_pixxcontrol_px2', '06.08.2024', PX2],
    ['artnet-pixxcontrol-px2-plus', 'ArtNet PixxControl PX2+', 'artnet_pixxcontrol_px2plus', '23.08.2023', PX2],
    ['dmx-pixxcontrol-dr', 'DMX PixxControl DR', 'dmx_pixxcontrol_dr', '13.07.2023', { top: ['USB', ...SWAPPED], bottom: ['5-12V', 'GND', 'GND', 'DATA', 'CLOCK'] }],
    ['hub75e-dot-matrix-control', 'HUB75E Dot-Matrix Control', 'artnet_hub75_dot_matrix_control', '31.01.2020', { left: ['Ethernet', 'GND', '+5V'], right: ['HUB75E'] }],
    ['minipixx-3-5-rdm', 'MiniPixx 3.5 RDM', 'minipixx_rdm', '08.06.2022', { left: SWAPPED, right: ['GND', 'DATA', '5V'] }],
    ['minipixx-4-5-rdm', 'MiniPixx 4.5 RDM', 'minipixx_rdm', '08.06.2022', { left: SWAPPED, right: ['GND', 'CLK', 'DATA', '5V'] }],
    ['minipixx-4-12-rdm', 'MiniPixx 4.12 RDM', 'minipixx_rdm', '08.06.2022', { left: SWAPPED, right: ['GND', 'CLK', 'DATA', '12V'] }],
    ['pixxrangeextender-5v', 'PixxRangeExtender 5V', 'pixx_range_extender_5v', '08.06.2022', { left: ['D', 'C', 'G'], right: ['5V', 'DO', 'CO', 'GND'] }],
    ['pixxrangeextender-12v', 'PixxRangeExtender 12V', 'pixx_range_extender_12v', '08.06.2022', { left: ['D', 'C', 'G'], right: ['12V', 'DO', 'CO', 'GND'] }],
    // Die Zuordnung nennt das Handbuch des X9HR, das den Splitter nicht erwähnt.
    ['pixxsplitter-dr8', 'PixxSplitter DR8', '', ''],
  ]),
  ...group('Relais und Analog', [
    ['artnet-relais-analog-interface-4', 'ArtNet Relais/Analog 4', 'artnet_relais_analog_interface_4', '13.12.2024', { top: [...POWER, 'Ethernet', ...DMX], bottom: [...contacts(4), ...ANALOG4] }, CONTACTS],
    ['dmx-relais-analog-interface-1', 'DMX Relais/Analog Interface 1', 'dmx_relais_analog_interface_1', '18.04.2024', { top: SWAPPED, bottom: ['12-24V', 'GND/0V', 'ANALOG', ...contacts(1)] }, CONTACTS],
    ['dmx-relais-analog-interface-4', 'DMX Relais/Analog 4', 'dmx_relais_analog_interface_4', '13.12.2024', { top: [...POWER, ...SWAPPED], bottom: [...contacts(4), ...ANALOG4] }, CONTACTS],
    ['dmx-relais-2', 'DMX-Relais 2', 'dmx_relais_interface_2', '30.06.2022', { bottom: ['1.1', '1.2', '1.3', '2.1', '2.2', '2.3', '12-24V', 'GND', ...DMX] }, CONTACTS],
    ['dmx-relais-2-inrush', 'DMX-Relais 2 INRUSH', 'dmx_relais_interface_2_inrush', '30.06.2022', { bottom: [...contacts(2), '12-24V', 'GND', ...DMX] }, CONTACTS],
    ['dmx-relais-8-inrush', 'DMX-Relais 8 INRUSH', 'dmx_relais_interface_8_inrush', '03.09.2026', RELAY8, CONTACTS],
    ['dmx-relais-8-inrush-plus', 'DMX-Relais 8 INRUSH+', 'dmx_relais_8_inrush_plus', '03.09.2026', RELAY8, CONTACTS],
    ['dmx-analog-0-10v-1-kanal', 'DMX-Analog Interface 1-Kanal', 'dmx_analog_interface_1', '20.06.2015', { left: [...DMX, '0V/GND', '+12V'], right: ['OUT+', '0V'] }],
    ['dmx-analog-0-10v-8-kanal', 'DMX-Analog 0-10V 8-Kanal', 'dmx_0_10v_interface_8', '13.06.2024', { top: DMX, bottom: ['V+', 'GND', 'GND', 'GND', ...numbered('OUT', 8)] }],
    ['dmx-servo-control-2', 'DMX-Servo-Control 2', 'dmx_servo_control2', '20.10.2021', { left: [...DMX, ...POWER], right: ['SERVO1', 'SERVO2'] }],
    ['dmx-stepper-rdm', 'DMX-Stepper RDM', 'dmx_stepper_rdm', '25.02.2026', { left: [...POWER, ...SWAPPED], right: ['2B', '2A', '1B', '1A', 'IN2', 'IN1', 'GND'] }],
    ['dmx-universal-demux', 'DMX-Universal-Demux', 'dmx_universal_demux', '12.12.2022', { top: DMX, bottom: ['V+', 'GND', 'GND', 'GND', ...numbered('OUT', 8)] }],
  ]),
  ...group('Schnittstellen', [
    ['artnet-dmx-mux16', 'ArtNet-DMX Mux16', 'artnet_dmx_mux_16', '18.10.2023', { top: [...POWER, 'Ethernet', ...SWAPPED], bottom: [...numbered('IN', 16), 'GND', '+5V'] }],
    ['artnet-dmx-mux24', 'ArtNet-DMX Mux24', 'artnet_dmx_mux_24', '20.10.2023', { top: [...POWER, 'Ethernet', 'IN24', 'IN23', 'IN22', 'IN21', 'IN20', 'IN19', 'IN18', 'IN17', '+5V', ...SWAPPED], bottom: [...numbered('IN', 16), 'GND', '+5V'] }],
    ['dmx-adressmodul-mit-led-display', 'DMX-Adressmodul mit LED-Display', 'dmx_adressmodul_7segment', '17.01.2024', { left: ['DMX- IN', 'DMX+ IN', 'GND'], right: ['DMX- OUT', 'DMX+ OUT', 'GND', '+5V', 'GND'] }],
    ['dmx-dsi-dali-interface-8', 'DMX-DSI/DALI 8', 'dmx_dsi_dali_interface_8', '03.05.2021', { top: DMX, bottom: ['V+', 'GND', 'GND', 'GND', ...numbered('OUT', 8)] }],
    ['dmx-iec62386-gateway', 'DMX-IEC62386 Gateway', 'dmx_iec62386', '30.09.2025', { top: ['A', 'B', 'A', 'B'], bottom: ['12-48V', 'GND', 'GND', 'DMX-', 'DMX+'] }],
    ['dmx-stage-profi-1-1-rdm', 'DMX Stage-Profi 1.1 RDM XLR3', 'dmx_sp11_rdm', '29.04.2026', STAGE],
    ['dmx-stage-profi-1-1-rdm-xlr5', 'DMX Stage-Profi 1.1 RDM XLR5', 'dmx_sp11_rdm', '29.04.2026', STAGE],
    ['dmx-stage-profi-1-1-poe-xlr3', 'DMX Stage-Profi 1.1 PoE XLR3', 'dmx_sp11_rdm', '29.04.2026', STAGE],
    ['dmx-stage-profi-1-1-poe-xlr5', 'DMX Stage-Profi 1.1 PoE XLR5', 'dmx_sp11_rdm', '29.04.2026', STAGE],
    // 1 bis 8: LSA-Klemmen des Netzwerkkabels.
    ['dmx-twinpoe-ap-rdm', 'DMX TwinPOE AP RDM', 'dmx_twinpoe_ap_rdm', '10.03.2021', { top: ['DMX1+', 'DMX1-', 'GND1', 'DMX2+', 'DMX2-', 'GND2'], bottom: numbered('', 8) }],
    ['dmx-universe-dr1-1-rdm', 'DMX Universe DR1.1 RDM', 'dmx_dr11_rdm', '29.04.2026', { top: ['Ethernet'], bottom: ['8-24V', 'GND', 'GND', 'DMX+', 'DMX-'] }],
    ['nanodmx-usb-interface', 'NanoDMX USB Interface', 'nanodmx_usb_interface', '04.03.2019', { left: ['USB'], right: ['DMX-OUT'] }, 'ohne Anschlussbild, nur Stecker genannt, nicht gegengeprüft'],
    ['wireless-artnet-dmx-11', 'Wireless ArtNet-DMX 1.1', 'wireless_artnet_dmx_11', '20.08.2021', { top: ['Antenne', 'USB'], bottom: [...SWAPPED, ...POWER] }],
  ]),
  ...group('Splitter und Merger', [
    ['dmx-splitter-4', 'DMX-Splitter 4', 'dmx_splitter_4', '15.02.2023', { top: [...POWER, ...prefixed('IN', DMX), ...prefixed('THRU', DMX)], bottom: outs(4) }, GROUPS],
    ['dmx-splitter-4-rdm', 'DMX-Splitter 4 RDM', 'dmx_splitter_4_rdm', '15.02.2023', SPLITTER4_RDM, GROUPS],
    ['dmx-splitter-4-rdm-plus', 'DMX-Splitter 4 RDM+', 'dmx_splitter_4_rdm_plus', '15.02.2023', SPLITTER4_RDM, GROUPS],
    ['dmx-splitter-6', 'DMX-Splitter 6', 'dmx_splitter_6', '15.02.2023', SPLITTER6, GROUPS],
    ['dmx-splitter-6-plus', 'DMX-Splitter 6+', 'dmx_splitter_6plus', '18.07.2023', SPLITTER6, GROUPS],
    ['dmx-merger-mk3-2in-1out', 'DMX-Merger MK3', 'dmx_merger_mk3', '24.06.2022', { top: ['USB'], bottom: ['GND', '7-24V', 'GND', 'DMX1-', 'DMX1+', 'GND', 'DMX2-', 'DMX2+', 'GND', 'DMX OUT-', 'DMX OUT+'] }],
  ]),
  ...group('Player und Zubehör', [
    ['artnet-player-x4', 'ArtNet Player X4', 'artnet_player_x', '13.11.2025', PLAYER_X],
    ['artnet-player-x8', 'ArtNet Player X8', 'artnet_player_x', '13.11.2025', PLAYER_X],
    ['artnet-player-x16', 'ArtNet Player X16', 'artnet_player_x', '13.11.2025', PLAYER_X],
    ['artnet-player-x16-plus', 'ArtNet Player X16+', 'artnet_player_x16plus', '07.11.2024', PLAYER_X],
    ['dmx-player-l-mk2', 'DMX-Player L MK2', 'dmx_player_l_mk2', '18.07.2023', { top: ['0V', '7-24V', 'DIG-IN', 'USB', ...DMX], bottom: [...numbered('PRG', 10), 'SPD+', 'SPD-', 'INTENS+', 'INTENS-', 'TRIGGER', 'IR', 'SCL', 'SDA', 'GND', '+5V'] }],
    ['dmx-player-xs', 'DMX-Player XS', 'dmx_player_xs', '24.06.2022', { top: ['RS232'], bottom: ['V+', 'GND', 'GND', 'DMX-', 'DMX+'] }],
    ['sd-player-8', 'SD-Player 8', 'sd_player8', '02.10.2025', { top: ['EXT', 'GND'], bottom: ['8-24V', 'GND', 'GND', 'DATA', 'CLK'] }],
    ['dmx-audio-unit', 'DMX-Audio Unit', 'dmx_audio_unit', '01.09.2026', { top: ['USB', 'LINE OUT'], bottom: ['8-24V', 'GND/0V', 'GND', 'DMX-', 'DMX+'] }],
    // Wird auf den TWI-Anschluss des ArtNet Player X gesteckt.
    ['dcf77-key', 'DCF77 Key', 'dcf77_key', '03.02.2021'],
    ['dcf77-sensor', 'DCF77 Sensor', 'dcf77_sensor', '03.02.2021', { left: ['5-24V', 'GND', 'DATA'] }, READ, 'B'],
    ['twi-analog-extension', 'TWI Analog Extension', 'twi_analog_extension', '05.06.2018', { left: TWI }],
    ['twi-programmdisplay-extension', 'TWI Programmdisplay Extension', 'twi_programmdisplay_extension', '17.01.2024', { left: TWI }],
  ]),
];
