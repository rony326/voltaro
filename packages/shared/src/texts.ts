import type { Role } from './roles';
import type { EntityKind, PageFormat, PageScale, PageType } from './entities';
import type { CheckIssue } from './checks';
import { MAX_WIRES, printScale } from './page';

/** Alle UI-Texte. Schweizer Rechtschreibung. */
export const ROLE_NAMES: Record<Role, string> = { admin: 'Admin', editor: 'Bearbeiter', reviewer: 'Prüfer', reader: 'Leser' };
export const PAGE_TYPE_NAMES: Record<PageType, string> = { schematic: 'Stromlaufplan', terminals: 'Klemmenplan', cover: 'Deckblatt', toc: 'Inhaltsverzeichnis', parts: 'Stückliste', cables: 'Kabelliste', front: 'Front' };
export const PAGE_FORMAT_NAMES: Record<PageFormat, string> = { A3L: 'A3 quer', A4P: 'A4 hoch', A4L: 'A4 quer' };
export const KIND_NAMES: Record<EntityKind, string> = { plants: 'Anlage', locations: 'Schrank', pages: 'Seite', devices: 'Betriebsmittel', placements: 'Symbol', junctions: 'Verbindungspunkt', connections: 'Verbindung', texts: 'Text', potentials: 'Potenzial', terminals: 'Klemme', cables: 'Kabel', cores: 'Ader', rails: 'Schiene', railSets: 'Schienensatz', wireColors: 'Farbe', panels: 'Gehäuse', cutouts: 'Ausschnitt' };
export const FIELD_NAMES: Record<string, string> = { tag: 'Kennzeichen', name: 'Name', number: 'Seitennummer', order: 'Reihenfolge', deletedAt: 'Gelöscht', plantId: 'Anlage', pos: 'Lage', rot: 'Drehung', mirror: 'Spiegelung', symbol: 'Symbol', label: 'Beschriftung', purpose: 'Verwendungszweck', manufacturer: 'Hersteller', article: 'Artikelnummer', busAddress: 'Physikalische Adresse', busLine: 'Linie', rating: 'Kenndaten', deviceId: 'Betriebsmittel', stripId: 'Leiste', kind: 'Art', level: 'Stock', reserve: 'Reserve', bridge: 'Brücke', terminalId: 'Klemme', coreId: 'Kabelader', cableId: 'Kabel', ref: 'Verweis', potentialId: 'Potenzial', color: 'Farbe', crossSection: 'Querschnitt', via: 'Verlauf', a: 'Anfang', b: 'Ende', text: 'Text', size: 'Grösse', locationId: 'Schrank', type: 'Typ', format: 'Format', railId: 'Schiene', y: 'Höhe', x1: 'Linkes Ende', x2: 'Rechtes Ende', style: 'Linienart', tap: 'Abgriffart', entries: 'Schienen', lineColor: 'Linienfarbe', join: 'Am Anschluss', origin: 'Ursprüngliche Leitung', building: 'Gebäude', section: 'Gebäudeteil', room: 'Raum', labels: 'Lage der Beschriftungen', purposeAt: 'Lage des Verwendungszwecks', blockPurposeAt: 'Lage des Blockzwecks', code: 'Kürzel', color2: 'Zweite Farbe', usage: 'Nutzung', colorId: 'Farbeintrag', scale: 'Massstab', w: 'Breite', h: 'Höhe', shape: 'Form' };

/** Nutzung der Einträge in der Vorlage der Farbtabelle (`WIRE_COLOR_TEMPLATE`), je Kürzel. */
export const COLOR_USAGE = {
  BR: 'L1', SW: 'L2, Laststromkreise', GR: 'L3', HBL: 'N', GNGE: 'PE', RT: 'Steuerspannung AC', DBL: 'Steuerspannung DC (+)',
  'WS-DBL': '0 V der Steuerspannung DC', 'WS-RT': 'Rückleiter der Steuerspannung AC',
  OR: 'Fremdspannung (bleibt bei ausgeschaltetem Hauptschalter)', WS: 'frei', VI: 'frei',
} as const;

/** Name einer verschiebbaren Beschriftung nach ihrem Schlüssel (`LABEL_KEY`). */
export function labelName(key: string): string {
  const [kind, rest = ''] = key.split(/:(.*)/);
  const names: Record<string, string> = { tag: 'Kennzeichen', rating: 'Kenndaten', potential: 'Potenzialname', note: 'Verweis', coil: 'Rückverweis', ref: 'Querverweis', mirror: 'Kontaktspiegel', purpose: 'Verwendungszweck', boxPurpose: 'Zweck der Klemme' };
  return kind === 'pin' ? `Anschluss ${rest}` : names[kind!] ?? key;
}
/** Verschiebung in mm, etwa `Kennzeichen 1,5/-0,5 mm`. */
export const labelOffset = (key: string, [dx, dy]: [number, number]) => `${labelName(key)} ${[dx, dy].map((n) => String(n / 100).replace('.', ',')).join('/')} mm`;

/** Feld eines Hinweises. «Name» allein sagt nicht, wessen: Potenziale und Schienensätze haben keine Seite, die es zeigt. */
const issueField = (i: CheckIssue) => (i.field === 'name' && i.kind === 'potentials' ? 'Potenzialname'
  : i.field === 'name' && i.kind === 'railSets' ? 'Name des Schienensatzes' : FIELD_NAMES[i.field ?? ''] ?? i.field);

const ISSUES: Record<CheckIssue['code'], (i: CheckIssue) => string> = {
  conflict: (i) => `${issueField(i)}: gleichzeitig gesetzt (${i.values.join(' / ')})`,
  duplicate: (i) => `${issueField(i)} ${i.values[0]} ist mehrfach vergeben`,
  orphan: (i) => `${KIND_NAMES[i.kind]} ohne übergeordnetes Objekt`,
  invalid: (i) => `${KIND_NAMES[i.kind]} mit ungültigen Daten`,
  empty: (i) => `${FIELD_NAMES[i.field ?? ''] ?? i.field} fehlt`,
  dangling: () => 'Verbindung ohne Ziel (Anschluss wurde gelöscht)',
  'open-end': () => 'Offenes Leitungsende',
  split: () => 'Eine Leitung wurde gleichzeitig zweimal geteilt. Bitte doppelte Stücke löschen.',
  'no-device': () => 'Symbol ohne Betriebsmittel (gelöscht)',
  'no-symbol': (i) => `Symbol ${i.values[0]} ist im Projekt nicht vorhanden`,
  'ref-open': () => 'Offener Verweis: Abbruchstelle ohne Ziel',
  'ref-broken': () => 'Verweisziel ist nicht mehr vorhanden',
  'ref-unchecked': (i) => `Ungeprüfter Verweis: ${i.values[0]}`,
  'pin-open': (i) => `Pflichtanschluss ${i.values[0]} ist nicht belegt`,
  'pin-full': (i) => `Mehr als ${MAX_WIRES} Leiter an ${i.values[0]}`,
  'terminal-busy': (i) => `Klemme ${i.values[0]} ist mehrfach belegt`,
  'terminal-missing': (i) => `Klemmensymbol an ${i.values[0]} ist keiner Klemme zugeordnet`,
  'core-busy': (i) => `Ader ${i.values[0]} ist mehrfach belegt`,
  'core-missing': () => 'Belegte Ader ist nicht mehr vorhanden',
  potentials: (i) => `Widersprüchliche Potenziale in einem Netz: ${i.values.join(' / ')}`,
  'rail-tap': () => 'Abgriff liegt ausserhalb der Schiene',
  'rail-missing': () => 'Abgriff an einer gelöschten Schiene',
  'rail-potential': () => 'Schiene ohne gültiges Potenzial',
  'rail-overlap': () => 'Schiene überlappt eine andere Schiene auf gleicher Höhe',
  'rail-length': () => 'Schiene ohne Länge: linkes Ende liegt nicht vor dem rechten',
  'contact-duplicate': (i) => `Anschlussnummern an ${i.values[0]} mehrfach vergeben: ${i.values.slice(1).join(', ')}`,
  'color-missing': () => 'Farbe ist gelöscht oder unbekannt',
};
export const issueText = (issue: CheckIssue): string => ISSUES[issue.code](issue);

export const T = {
  deletedNamed: (name: string) => `«${name}» gelöscht.`, deletedTerminal: (name: string, drawn: boolean) => `Klemme ${name} gelöscht.${drawn ? ' Das Symbol bleibt stehen und wird als nicht zugeordnet gemeldet.' : ''}`,
  dismiss: 'Hinweis schliessen', macro: 'Makro',
  groupEdit: 'Bearbeiten', groupWiring: 'Verdrahtung', groupReview: 'Abstimmung', groupSetup: 'Vorhaben', groupOutput: 'Ausgabe',
  review: 'Prüfung', comments: 'Kommentare',
  commentAdd: 'Kommentieren', commentDone: 'Erledigt', commentReopen: 'Wieder öffnen', commentShowDone: 'Auch Erledigte zeigen', commentNone: 'Keine offenen Kommentare.',
  commentOnPage: 'Kommentar zur Seite', commentOnElement: 'Kommentar zur Auswahl', commentPending: 'wartet auf Verbindung', commentNoPage: 'Seite nicht mehr vorhanden',
  commentRejected: 'Kommentar nicht übernommen:', commentDoneBy: (name: string) => `erledigt von ${name}`,
  reviewCabinets: 'Schränke', reviewState: 'Stand', reviewActions: 'Aktionen', reviewRevisions: 'Revisionen', reviewVersions: 'Versionsstände', reviewNone: 'Noch keine.',
  reviewOpen: 'In Bearbeitung', reviewIndex: 'Revisionsindex', reviewNote: 'Änderungstext', reviewReason: 'Grund der Rückweisung', reviewSubmit: 'Zur Prüfung einreichen',
  reviewApprove: 'Freigeben', reviewReject: 'Zurückweisen', reviewReopen: 'Neue Revision eröffnen', reviewSinceSubmit: 'Änderungen seit dem Einreichen',
  reviewReleased: (label: string) => `Freigegeben, Revision ${label}`, reviewWaiting: (label: string, by: string) => `Revision ${label} wartet auf Prüfung (${by})`,
  reviewEditingAfter: (label: string) => `In Bearbeitung nach Revision ${label}`, reviewDeviation: (label: string) => `Abweichung von Revision ${label} prüfen`,
  reviewConfirmReopen: 'Der Schrank wird wieder beschreibbar. Die freigegebene Revision bleibt unverändert erhalten. Fortfahren?',
  reviewConfirmRestore: (label: string) => `Den Stand «${label}» wiederherstellen? Er wird als neue Änderung geschrieben; vorher entsteht ein Versionsstand.`,
  reviewSkipped: (names: string) => `Freigegeben und daher unverändert: ${names}`,
  reviewWaitSaved: 'Einreichen und Versionsstände sind möglich, sobald alle Änderungen gesichert sind.',
  reviewStatus: { submitted: 'wartet auf Prüfung', approved: 'freigegeben', rejected: 'zurückgewiesen' },
  reviewFile: 'Projektdatei', reviewCompare: 'Vergleichen', reviewRestore: 'Wiederherstellen', reviewVersionName: 'Name des Versionsstands', reviewVersionNote: 'Bemerkung', reviewCreateVersion: 'Versionsstand sichern',
  shareTitle: 'Link für Vor-Ort-Ansicht', shareIssue: 'Ausstellen', shareReissue: 'Neu ausstellen', shareRevoke: 'Widerrufen', shareCopy: 'Kopieren', shareCopied: 'Kopiert',
  shareLink: 'Link', shareQr: 'QR-Code des Links', shareNone: 'Kein Link ausgestellt.', shareNeverUsed: 'Noch nie abgerufen.',
  shareLastUsed: (at: string) => `Zuletzt abgerufen: ${at}`, shareCopyFailed: 'Kopieren nicht möglich. Der Link ist markiert und kann von Hand kopiert werden.',
  shareHint: 'Link vor der Freigabe ausstellen, sonst fehlt der Code im PDF.',
  shareConfirmReissue: 'Bereits gedruckte Codes werden ungültig. Neu ausstellen?', shareConfirmRevoke: 'Bereits gedruckte Codes werden ungültig. Link widerrufen?',
  reviewAdopt: 'In Revisionsliste übernehmen', reviewAdopted: 'bereits übernommen',
  reviewComparison: 'Vergleich', reviewFrom: 'Von', reviewTo: 'Nach', reviewCurrent: 'Aktueller Stand', reviewNoDifference: 'Keine Unterschiede.', reviewTruncated: 'Zu viele Unterschiede: Es wird nur ein Teil gezeigt.',
  reviewChange: { added: 'neu', removed: 'entfernt', changed: 'geändert' }, reviewSetting: 'Einstellung', reviewPage: 'Seite', reviewLegendRemoved: 'rot: entfernt', reviewLegendAdded: 'grün: neu',
  lockedSkipped: (n: number) => `${n} Werte in freigegebenen Schränken wurden nicht geändert.`,
  releasedPage: (label: string) => `Freigegeben (Revision ${label}), schreibgeschützt`, releasedMark: 'Rev.',
  lockedPending: 'Änderungen an einem freigegebenen Schrank wurden nicht übernommen. Sie liegen nur auf diesem Gerät.',
  localCopy: 'lokaler Stand', saveLocal: 'Lokalen Stand sichern', discardLocal: 'Lokale Änderungen verwerfen',
  confirmDiscard: 'Die nicht angenommenen Änderungen auf diesem Gerät werden endgültig gelöscht. Vorher gesichert?',
  localLeft: 'Auf diesem Gerät liegt noch eine lokale Kopie dieses Projekts.', deleteLocal: 'Lokale Kopie löschen',
  confirmDeleteLocal: 'Die lokale Kopie samt nicht übertragener Änderungen wird endgültig gelöscht.',
  localHint: 'Die Sicherung enthält nur, was auf diesem Gerät geöffnet war. Sie lässt sich in der Projektliste als eigenes Projekt einlesen.',
  outdated: 'Es gibt eine neue Programmversion. Bitte neu laden.', reload: 'Neu laden',
  changePassword: 'Passwort ändern', currentPassword: 'Bisheriges Passwort', newPassword: 'Neues Passwort', passwordChanged: 'Passwort geändert. Andere Sitzungen wurden beendet.',
  setPassword: 'Passwort setzen', newPasswordFor: (email: string) => `Neues Passwort für ${email}`,
  signInWith: (name: string) => `Mit ${name} anmelden`,
  signInFailure: {
    'nicht-erreichbar': 'Der Anmeldedienst ist nicht erreichbar.', abgelaufen: 'Die Anmeldung ist abgelaufen. Bitte erneut versuchen.', fehlgeschlagen: 'Die Anmeldung ist fehlgeschlagen.',
    unbestaetigt: 'Der Anmeldedienst bestätigt die E-Mail-Adresse nicht. Bitte an die Administration wenden.', 'kein-konto': 'Für diese Anmeldung gibt es hier kein Konto. Bitte an die Administration wenden.',
  },
  oidcLinked: 'mit Anmeldedienst verknüpft', oidcUnlink: 'Verknüpfung lösen',
  login: 'Anmelden', logout: 'Abmelden', email: 'E-Mail', password: 'Passwort', projects: 'Projekte', users: 'Konten', members: 'Mitglieder', history: 'Protokoll',
  newProject: 'Neues Projekt', create: 'Anlegen', cancel: 'Abbrechen', remove: 'Entfernen', save: 'Speichern', back: 'Zurück', close: 'Schliessen', rename: 'Umbenennen',
  importFile: 'Projektdatei einlesen', exportFile: 'Projektdatei exportieren', noProjects: 'Noch keine Projekte. Lege eines an oder lies eine Projektdatei ein.',
  projectName: 'Projektname', displayName: 'Anzeigename', systemAdmin: 'Systemadministrator', disable: 'Sperren', enable: 'Entsperren', disabled: 'gesperrt',
  connected: 'Verbunden', connecting: 'Verbinde …', offline: 'Offline – Änderungen werden lokal gespeichert', offlineNoStore: 'Offline – lokale Kopie ist für dieses Projekt abgeschaltet, Änderungen gehen beim Schliessen verloren',
  pending: (n: number) => `${n} ${n === 1 ? 'Änderung' : 'Änderungen'} ausstehend`,
  denied: 'Kein Zugriff mehr auf dieses Projekt.', rejected: 'Du hast kein Schreibrecht mehr. Lokale Änderungen wurden vom Server nicht übernommen.', readOnly: 'Nur lesen',
  undo: 'Rückgängig', redo: 'Wiederholen', partialUndo: 'Teilweise rückgängig gemacht: Jemand anderes hat den Wert inzwischen geändert.',
  terminals: 'Klemmen', cables: 'Kabel', strip: 'Klemmenleiste', newStrip: 'Neue Leiste', terminal: 'Klemme', assignTerminal: 'Klemme zuordnen', terminalKind: 'Art', level: 'Stock', reserve: 'Reserve',
  addTerminal: 'Klemme anfügen', addReserve: 'Reserveklemme anfügen', insertAfter: 'Darunter einfügen', addLevel: 'Stock hinzufügen', bridgeSelected: 'Brücken', unbridge: 'Brücke lösen', selectTerminal: 'Auswählen', sortByNumber: 'Nach Nummer sortieren', renumberTerminals: 'Klemmen neu nummerieren: Vorschau',
  externalTarget: 'Externes Ziel', internalTarget: 'Internes Ziel', cable: 'Kabel', core: 'Ader', pageRef: (format: '.' | '/' = '.') => `Seite${format}Pfad`, terminalPdf: 'PDF Klemmenplan', noStrips: 'Noch keine Klemmenleiste. Platziere eine Klemme in einem Plan oder lege eine Leiste an.', sideHint: 'Anschluss 2 ist die externe, Anschluss 1 die interne Seite. Drehen um 180° tauscht oben und unten.',
  newCable: 'Neues Kabel', cableTag: 'Kabelbezeichnung', cableType: 'Typ', coreCount: 'Anzahl Adern', addCore: 'Ader anfügen', usage: 'Verwendung', unused: 'frei', noCables: 'Noch kein Kabel.', cableCore: 'Kabelader', noCore: 'keine',
  export: 'Drucken / PDF', projectData: 'Projektdaten', legends: 'Legenden', lists: 'Listen', deviceData: 'Angaben zum Betriebsmittel',
  exportScope: 'Umfang', allCabinets: 'Gesamte Anlage', parts: 'Bestandteile', blackWhite: 'Schwarzweiss', controlMark: 'Kontrollmass 100 mm aufdrucken', createPdf: 'PDF erstellen', printHint: 'Massstabsgetreu drucken: im PDF-Programm «Tatsächliche Grösse» bzw. 100 % wählen. A4: Inhalt auf ' + Math.round(printScale('A4L') * 100) + ' % verkleinert, Kontrollmass prüfen.', chooseCabinet: 'Mindestens einen Schrank wählen.',
  projectFields: 'Projektfelder', cabinetFields: 'Abweichungen je Schrank', customFields: 'Eigene Felder', newField: 'Neues Feld', likeProject: 'wie Projekt', logo: 'Logo', uploadLogo: 'Logo hochladen', removeLogo: 'Logo entfernen', logoHint: 'PNG oder JPEG. Grosse Bilder werden verkleinert.', logoInvalid: 'Das Bild konnte nicht verwendet werden.',
  titleBlock: 'Schriftfeld', resetTemplate: 'Auf Vorlage zurücksetzen', templateHint: 'Platzhalter: {project}, {plant}, {location}, {pageName}, {page}, {sheet}, {docType}, {customer}, {projectNumber}, {creator}, {checker}, {date}, {revision}, je Schrank {building}, {section}, {room} und eigene Felder als {Feldname}. {logo} setzt das Logo.', cellLabel: 'Beschriftung', cellContent: 'Inhalt', column: 'Von links (‰)', columnWidth: 'Breite (‰)', rowTop: 'Von oben (mm)', rowHeight: 'Höhe (mm)', addCell: 'Feld anfügen',
  revisions: 'Revisionen', addRevision: 'Revision eintragen', revisionIndex: 'Index', revisionDate: 'Datum', revisionText: 'Änderung', revisionBy: 'Name', wholeProject: 'Ganzes Projekt',
  newLegend: 'Neue Legende', legendName: 'Name der Legende', categories: 'Betriebsmittelgruppen', legendPdf: 'PDF der Legende', noRows: 'Keine passenden Betriebsmittel in diesem Schrank.', partsList: 'Stückliste', cableList: 'Kabelliste',
  data: 'Projektdaten', scopeSelection: 'Ausgewählte Schränke', templateInvalid: 'Das Feld läge ausserhalb des Schriftfelds oder ist unvollständig; nicht übernommen.',
  columns: 'Spalten', columnField: 'Inhalt', columnTitle: 'Überschrift', columnShare: 'Breitenanteil', addColumn: 'Spalte hinzufügen',
  libraries: 'Bibliotheken', library: 'Bibliothek', basicLibrary: 'Grundbibliothek', knxLibrary: 'KNX', loxoneLibrary: 'Loxone', powerLibrary: 'Netzteile und Zähler', dmx4allLibrary: 'DMX4ALL', waveshareLibrary: 'Waveshare', siemensLibrary: 'Siemens LOGO!', wagoLibrary: 'WAGO 750', front22Library: 'Front 22 mm', globalLibrary: 'für alle', projectLibrary: 'dieses Projekt', newLibrary: 'Neue Bibliothek', libraryName: 'Name der Bibliothek', libraryForAll: 'Für alle Projekte', symbolCount: (n: number) => `${n} ${n === 1 ? 'Symbol' : 'Symbole'}`,
  importLibrary: 'Bibliothek einlesen', fileInvalid: 'Die Datei ist nicht lesbar.', exportLibrary: 'Exportieren', report: 'Importbericht', reportSummary: (ok: number, bad: number) => `${ok} übernommen, ${bad} fehlerhaft`, askTitle: 'Bitte bestätigen', askProceed: 'Fortfahren', askChange: 'Ändern', askLeave: 'Verlassen', askRestore: 'Wiederherstellen', confirmDeleteLibrary: 'Bibliothek löschen? Bereits platzierte Symbole bleiben in den Plänen.', libraryOffline: 'Diese Bibliothek braucht eine Verbindung zum Server.', moreResults: (shown: number, total: number) => `${shown} von ${total}. Bitte Suche verfeinern.`, noSymbols: 'Keine Symbole gefunden.',
  invalidSymbol: 'Das Symbol ist unvollständig oder ungültig.', symbolEditor: 'Symboleditor', newSymbol: 'Neues Symbol', deviceBoxTool: 'Gerätekasten', terminalBlockTool: 'Klemmenblock', blockTerminals: 'Klemmen', blockTerminalsHint: 'Namen mit Leerzeichen trennen, z. B. L N PE', blockPurpose: 'Verwendungszweck', blockExternalUp: 'Extern oben (Einspeisung)', blockPlace: 'Setzen', blockTemplates: 'Vorlagen',
  blockProblem: { empty: 'Mindestens eine Klemme eintragen.', many: (n: number) => `Höchstens ${n} Klemmen.`, long: (n: number) => `Ein Name hat höchstens ${n} Zeichen.`, duplicate: (names: string[]) => `Doppelter Name: ${names.join(', ')}.` },
  blockEdit: 'Klemmen des Blocks', blockStripTag: 'Kennzeichen', blockTerminal: 'Klemme', blockLeft: 'Nach links', blockRight: 'Nach rechts', blockAfter: 'Danach einfügen', blockFirst: 'Vorn einfügen', blockRemove: 'Entfernen', blockNameBad: 'Name ungültig oder schon vergeben.', blockNotRow: 'Dieser Block ist keine waagrechte Reihe. Klemmen lassen sich im Klemmeneditor ändern.', removedBlockTerminal: (name: string) => `Klemme ${name} mit Kästchen und Leitungen entfernt.`,
  blockLabel: (names: string[]) => `Klemmenblock ${names.join(' ')}`.slice(0, 80), deletedBlock: 'Klemmenblock gelöscht.', editSymbol: 'Bearbeiten', symbolName: 'Symbolname', category: 'Kategorie', symbolRole: 'Funktion', roleNames: { other: 'Gewöhnlich', coil: 'Spule', contact: 'Kontakt', terminal: 'Klemme', link: 'Abbruchstelle', view: 'Ansicht' },
  toolLine: 'Linie', toolRect: 'Rechteck', toolCircle: 'Kreis', toolLabel: 'Beschriftung', toolPin: 'Anschluss', toolHint: 'Linie: Punkte klicken, Doppelklick beendet. Rechteck und Kreis: zwei Klicks. Raster 0,5 mm, Anschlüsse 2,5 mm.', textContent: 'Textinhalt', pinNameLabel: 'Anschlussname', pinDirection: 'Richtung', dirNames: { up: 'oben', down: 'unten', left: 'links', right: 'rechts' }, required: 'Pflichtanschluss',
  importSvgFile: 'SVG einlesen', svgScale: 'Massstab (mm je SVG-Einheit)', skipped: 'Nicht übernommen', drawnParts: 'Bestandteile', undoLast: 'Letzten entfernen', saveSymbol: 'Symbol speichern', savedVersion: (v: number) => `Gespeichert als Version ${v}.`, chooseLibrary: 'Zuerst eine eigene Bibliothek anlegen.', pinsTop: 'Anschlüsse oben', pinsByComma: (label: string) => `${label}, durch Komma getrennt`, pinsBottom: 'Anschlüsse unten', pinsLeft: 'Anschlüsse links', pinsRight: 'Anschlüsse rechts', onePerLine: 'ein Name je Zeile', placeSymbol: 'Platzieren',
  andMore: (n: number) => `… und ${n} weitere`, searchDevice: 'Betriebsmittel suchen',
  deviceOption: (designation: string, purpose?: string) => purpose ? `${designation} · ${purpose}` : designation,
  tables: 'Tabellen', renumber: 'Neu nummerieren', renumberHint: 'Nur automatisch vergebene Kennzeichen ändern sich. Von Hand gesetzte bleiben.', scope: 'Bereich', scopePage: 'Diese Seite', scopeLocation: 'Dieser Schrank', scopeAll: 'Ganzes Projekt',
  renumberContacts: 'Anschlüsse neu nummerieren', renumberContactsHint: 'Nur automatisch vergebene Anschlussnummern der Kontakte ändern sich, in Blattreihenfolge. Von Hand gesetzte bleiben.',
  nothingToChange: 'Nichts zu ändern.', location: 'Schrank', before: 'Bisher', after: 'Neu', applyCount: (n: number) => `${n} ${n === 1 ? 'Änderung' : 'Änderungen'} übernehmen`, preview: 'Vorschau',
  table: 'Tabelle', search: 'Suchen', replaceWith: 'Ersetzen durch', replacePreview: 'Ersetzen: Vorschau', csvExport: 'CSV exportieren', csvImport: 'CSV einlesen', csvProtect: 'Formelschutz',
  csvRawWarning: 'Ohne Formelschutz führen Tabellenprogramme Werte, die mit = + - oder @ beginnen, als Formel aus.', unknownRows: (n: number) => `${n} ${n === 1 ? 'Zeile passt' : 'Zeilen passen'} zu keinem Objekt und ${n === 1 ? 'wird' : 'werden'} nicht übernommen.`,
  field: 'Feld', value: 'Wert', context: 'Zusammenhang', numbering: 'Nummerierung', numberFormat: 'Format', numberStart: 'Startwert', numberHint: 'Platzhalter: {page} Seite, {path} Pfad, {letter} Kennbuchstabe, {n} laufend. Der Kennbuchstabe und eine der anderen Angaben sind nötig.', projectSetting: 'wie Projekt', invalidFormat: 'Format unvollständig, nicht übernommen.',
  channel: 'Kanal', chooseChannel: 'Kanal wählen', noChannel: 'Kein Kanal', channelConflict: 'Kanal im Konflikt: neu wählen',
  channelOption: (label: string, kind: string, usedAt?: string) => `${label} · ${kind}${usedAt ? ` (belegt ${usedAt})` : ''}`,
  channelKinds: { relay: 'Relaisausgang', output: 'Digitalausgang', input: 'Digitaleingang', analogIn: 'Analogeingang', analogOut: 'Analogausgang', dimmer: 'Dimmerkanal', dmx: 'DMX-Kanal' },
  noFittingChannels: 'Das Gerät hat keinen passenden Kanal für dieses Symbol. Öffner und Wechsler brauchen einen Wechslerkanal.',
  noChannels: 'Das Betriebsmittel hat keine Kanäle. Unter «Betriebsmittel» ein Gerät mit Kanälen wählen, etwa einen Loxone Miniserver.',
  detach: 'Eigenes Betriebsmittel', pinNames: 'Anschlussbezeichnungen', pin: 'Anschluss', potential: 'Potenzial', newPotential: 'Neues Potenzial',
  reference: 'Verweis', searchTarget: 'Ziel suchen', pickTarget: 'Ziel anklicken', unlink: 'Verweis trennen', freeReference: 'Freitext-Verweis', unchecked: 'ungeprüft', jump: 'Hinspringen', noTargets: 'Keine passende Abbruchstelle.', missingTarget: 'Ziel fehlt', pickHint: 'Ziel-Abbruchstelle anklicken, auch auf einer anderen Seite.',
  paths: 'Pfade je Blatt', projectValue: (n: number) => `Projektwert (${n})`, confirmPaths: 'Eine andere Pfadanzahl verschiebt keine Elemente, ändert aber alle Querverweise (Seite.Pfad). Ändern?',
  pdfPage: 'PDF der Seite', pdfLocation: 'PDF des Schranks', pdfAll: 'PDF', settings: 'Einstellungen', letters: 'Kennbuchstabe',
  lettersHint: 'Startbelegung zu IEC 81346-2:2019. Gilt für neu platzierte Symbole.',
  editor: 'Zeichnung', sheet: 'Blatt', symbols: 'Symbole', searchSymbols: 'Symbol suchen', recentSymbols: 'Zuletzt verwendet', paletteView: 'Ansicht der Symbole', paletteViews: { tiles: 'Kacheln', list: 'Liste' }, macros: 'Makros', macroName: 'Name des Makros', saveMacro: 'Als Makro speichern',
  unverified: 'Darstellung fachlich ungeprüft', symbolSource: 'Quelle', toolSelect: 'Auswählen (V)', toolWire: 'Verbinden (W)', toolText: 'Text (T)', snapRow: 'Zeile mittig', snapColumn: 'Spalte mittig', placeHint: 'Klicken setzt, R dreht, Esc beendet', paste: 'Einfügen', newText: 'Text',
  rotate: 'Drehen (R)', mirror: 'Spiegeln (X)', selected: (n: number) => `${n} Elemente ausgewählt`, editingElement: (name: string) => `${name} bearbeitet dieses Element gerade.`,
  quickMenu: 'Schnellfenster', quickPurpose: 'Funktion', quickMore: 'Weitere Kenndaten', quickHint: 'Text erscheint sofort · Klick daneben übernimmt · Esc verwirft', quickAll: 'Alle Eigenschaften ›', ratingSteps: 'Kenndaten in Schritten', ratingValue: 'Wert:', ratingRecent: 'Zuletzt im Projekt verwendet', ratingBack: 'Zurück', ratingClear: 'Wert löschen',
  ratingStepNames: { curve: 'Charakteristik', amps: 'Nennstrom in A', form: 'Bauform', fuseClass: 'Betriebsklasse', rated: 'Nennstrom', residual: 'Bemessungsfehlerstrom', rcdType: 'Typ' },
  deviceTag: 'Betriebsmittelkennzeichen', device: 'Betriebsmittel', coreNumber: 'Adernummer', coreColor: 'Aderfarbe (IEC 60757)', crossSection: 'Querschnitt in mm²', net: 'Netz', openNet: 'offen', moved: 'verschoben',
  pageNotLocal: 'Diese Seite ist nicht lokal gespeichert. Sie erscheint, sobald wieder eine Verbindung besteht.',
  addPlant: 'Anlage', addLocation: 'Schrank', addPage: 'Seite', delete: 'Löschen', up: 'Nach oben', down: 'Nach unten', emptyTree: 'Noch keine Anlage. Lege die erste an.',
  select: 'Wähle links ein Objekt aus.', tree: 'Projektbaum', sidePages: 'Seiten', openBeside: 'Daneben öffnen', secondPage: 'Zweite Seite', swapPages: 'Tauschen', closeSecond: 'Schliessen', splitHandle: 'Breite der beiden Seiten', secondReadOnly: 'Nur Ansicht', sideCollapse: 'Einklappen', sideAreas: 'Seitenbereiche', properties: 'Eigenschaften', checks: 'Prüfungen', noIssues: 'Keine Hinweise.', online: 'Online',
  pinned: 'Von Hand gesetzt und fixiert', unlock: 'Fixierung aufheben', automatic: 'Automatischer Vorschlag', conflict: 'Gleichzeitig gesetzt. Welcher Wert gilt?', use: 'Übernehmen',
  changedMeanwhile: (v: string) => `Inzwischen geändert auf «${v}».`, keepMine: 'Meinen Wert setzen', discardMine: 'Verwerfen',
  editing: (name: string) => `${name} bearbeitet dieses Feld gerade.`, overrideReason: 'Begründung', override: 'Doppelte Vergabe übersteuern', overridden: 'übersteuert',
  type: 'Typ', format: 'Format', orphans: 'Ohne Zuordnung', reattach: 'Wieder einhängen',
  confirmLogout: 'Es gibt noch nicht übertragene Änderungen. Beim Abmelden gehen sie verloren. Trotzdem abmelden?', logoutOnline: 'Abmelden braucht eine Verbindung zum Server.',
  confirmLeave: 'Es gibt noch nicht übertragene Änderungen. Projekt trotzdem verlassen?', networkError: 'Der Server ist nicht erreichbar.', offlineAllowed: 'Lokale Kopie für Offline-Arbeit erlauben',
  treeView: 'Gliederung', treeViews: { plant: 'nach Anlage', site: 'nach Standort' }, noSite: 'Ohne Standort', site: 'Standort',
  noCabinets: 'Noch kein Schrank. Angelegt wird in der Ansicht «nach Anlage».',
  toolRail: 'Schiene (S)', railSets: 'Schienensätze', railName: (n: number) => `Schiene ${n}`, railSetName: 'Name des Schienensatzes', railSetPlaceholder: 'Name des Satzes', saveRailSet: 'Als Satz speichern',
  copyPreviousRails: 'Schienen der Vorseite übernehmen', railHint: 'Satz wählen, Namen bei Bedarf ändern, dann auf das Blatt klicken. Gleichnamige Potenziale werden verwendet.',
  railPlaceHint: 'Klicken setzt den Satz, Esc beendet', railSetNameMissing: 'Der Name des Satzes fehlt.', railNamesMissing: 'Jede Schiene braucht einen Namen.',
  railSetSaved: (name: string) => `Satz «${name}» gespeichert.`, railSetNewName: 'Satz umbenennen in', renameRailSet: 'Satz umbenennen', deleteRailSet: 'Satz löschen', railEnd: 'Schienenende ziehen', railRange: (from: string, to: string) => `Von ${from} mm bis ${to} mm`,
  splitRailName: 'Name des neuen Potenzials', splitRailThis: 'Nur diese Schiene abtrennen', splitRailFollowing: 'Ab hier für alle folgenden Seiten abtrennen',
  splitRailTaken: (name: string) => `Ein Potenzial «${name}» gibt es schon.`, splitRailLoading: 'Folgeseiten werden geladen …',
  resetRoute: 'Verlauf zurücksetzen', resetLabels: 'Beschriftungen zurücksetzen',
  pinFull: `Anschluss belegt (${MAX_WIRES} Leiter)`,
  wireHint: '1–5 Polzahl, 0 wie Gerät · Enter endet frei · Esc bricht ab',
  poles: (n: number | null, auto: number | null) => (n === null ? `Pole: wie Gerät${auto ? ` (${auto})` : ''}` : `Pole: ${n}`),
  polesMissing: (n: number) => `${n} ${n === 1 ? 'Pol hat' : 'Pole haben'} kein Gegenstück (rot) und ${n === 1 ? 'wird' : 'werden'} nicht gezeichnet.`,
  polesSkipped: 'Phasen vor dem angeklickten Pol bleiben unverbunden (gestrichelt rot).',
  terminalPurpose: 'Zweck', purposeSide: 'Zweck steht', blockPurposeSide: 'Verwendungszweck steht', purposeSideNames: { right: 'rechts', top: 'oben', bottom: 'unten' }, purposeSideMixed: 'verschieden', terminalOwnPurpose: 'Zweck der Klemme', terminalPurposeHint: 'Leer: Verwendungszweck des Schutzorgans, an dem die Klemme hängt.',
  searchHint: 'Kennzeichen, Klemme, Seite, Schrank, Potenzial oder Kabel', searchShortcut: 'Strg+K', searchEmpty: 'Nichts gefunden.',
  searchPages: (n: number) => (n === 1 ? '1 Seite' : `${n} Seiten`),
  searchKinds: { device: 'Betriebsmittel', terminal: 'Klemme', page: 'Seite', location: 'Schrank', potential: 'Potenzial', cable: 'Kabel' },
  lineStyle: 'Linienart', lineStyleNames: { solid: 'durchgezogen', dash: 'gestrichelt', dashdot: 'strichpunktiert' },
  tapStyle: 'Abgriffart', tapStyleNames: { dot: 'Punkt', loop: 'durchgeschlauft' },
  pinJoin: 'Am Anschluss', pinJoinDefault: 'Vorgabe', pinJoinHint: 'Hängen mehrere Leitungen am selben Anschluss, läuft nach der Vorgabe jede weitere schräg und ohne Punkt weiter.',
  color: 'Farbe', noColor: 'Keine Farbe', setBlack: 'Schwarz setzen', lineColor: 'Linienfarbe', potentialStyleHint: 'Gilt für das ganze Potenzial: alle Schienen und Leitungen darauf.',
  rows: 'Zeilen je Blatt', rowsHint: '0 = keine Zeilen. Gilt auch für bestehende Seiten; freigegebene Revisionen bleiben unverändert.',
  sheetFormat: 'Blattformat', sheetFormatPerPage: 'Je Seite wählbar', sheetFormatProject: (name: string) => `${name} (Projekt)`,
  sheetFormatHint: 'Ein festes Blattformat gilt für alle Seiten und alle erzeugten Blätter (Deckblatt, Verzeichnisse, Listen, Klemmenplan). A4 quer wird auf der Fläche von A3 gezeichnet und rund 71 % gross gedruckt. Sind für A3 und A4 verschieden viele Pfade eingestellt, ändern sich die Querverweise.',
  portraitKept: 'Diese Seite ist als A4 hoch gespeichert und folgt dem Projektformat nicht.', toProjectFormat: 'Auf Projektformat umstellen',
  confirmToProjectFormat: 'Das Blatt wird quer. Was tiefer als 297 mm liegt, steht danach ausserhalb des Blatts. Umstellen?',
  refFormat: 'Verweisformat', refFormatNames: { '.': '13.1 (Seite.Pfad)', '/': '13/1 (Seite/Pfad)' },
  /** Projekteinstellung `wireCodes`. */
  wireCodes: 'Farbkürzel anzeigen',
  qrCaption: 'Aktuelles PDF: Code scannen',
  qrUrl: 'Adresse für den QR-Code', qrUrlInvalid: 'Bitte eine vollständige Adresse mit http:// oder https:// eingeben, ohne Benutzername und Passwort.',
  qrUrlHint: 'Leer: Der QR-Code auf dem Deckblatt führt zum Link für Vor-Ort-Ansicht, falls einer ausgestellt ist. Mit Adresse führt er immer dorthin, z. B. zum PDF auf einem eigenen Server. Gilt für PDF, die danach entstehen.',
  colorTable: 'Farben', secondColor: 'Zweite Farbe', colorUsage: 'Nutzung', colorCode: 'Kürzel', applyColorTemplate: 'Standardtabelle übernehmen',
  colorUsageHint: 'Die Angaben zur Nutzung sind gegen keine Norm geprüft.',
  newColorCode: 'Neues Kürzel', newColorValue: 'Neuer Farbwert', newColorUsage: 'Neue Nutzung', addColor: 'Farbe anlegen',
  /** Auswahl am Potenzial und an der Leitung. */
  chooseColor: 'Farbe wählen', noColorChoice: 'keine', ownColor: 'eigene Farbe', deletedColor: 'gelöschte Farbe',
  colorOption: (code: string, usage: string) => (usage ? `${code} – ${usage}` : code),
  colorInvalid: (rule: string) => `Ungültige Farbe: ${rule}.`, colorCodeRule: (max: number) => `Kürzel mit 1 bis ${max} Zeichen`,
  colorValueRule: 'Farbwert der Form #rrggbb', color2ValueRule: 'zweiter Farbwert der Form #rrggbb', colorUsageRule: 'Nutzung mit höchstens 200 Zeichen',
  colorGone: 'Die Farbe ist gelöscht.',
  minLength: (n: number) => `Mindestens ${n} Zeichen`, role: 'Rolle', add: 'Hinzufügen', more: 'Mehr laden', unknownUser: 'System', new: 'neu', loading: 'Lade …',
  scale: 'Massstab', pageScaleNames: { 1: '1:1', 2: '1:2', 5: '1:5', 10: '1:10' } satisfies Record<PageScale, string>,
} as const;

export const DEFAULTS = { plantTag: '=A', locationTag: '+S', plantName: 'Neue Anlage', locationName: 'Neuer Schrank', pageName: 'Neue Seite' } as const;

/** Farbkürzel nach IEC 60757. */
export const CORE_COLORS = ['BK', 'BN', 'RD', 'OG', 'YE', 'GN', 'BU', 'VT', 'GY', 'WH', 'PK', 'TQ', 'GNYE'] as const;
