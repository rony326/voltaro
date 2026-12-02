/** Öffnet die Platzierung das Schnellfenster? Nur mit vorhandenem Betriebsmittel und nie bei Klemmen. */
export function quickTarget(p: { terminalId?: unknown; deviceId?: string | null } | undefined, hasDevice: (id: string) => boolean): boolean {
  return !!p && !p.terminalId && !!p.deviceId && hasDevice(p.deviceId);
}

/** Knopfzeile der Kenndaten: die ersten `max` Vorschläge; ein gesetzter Wert steht immer vorne. */
export function chipRow(options: string[] | undefined, value: string, max = 7): { chips: string[]; more: boolean } {
  if (!options?.length) return { chips: [], more: false };
  const head = options.slice(0, max);
  if (!value || head.includes(value)) return { chips: head, more: options.length > max };
  const rest = options.filter((o) => o !== value);
  return { chips: [value, ...rest.slice(0, max - 1)], more: rest.length > max - 1 };
}

/** Öffnet das Schnellfenster nach dem Setzen? Nur bei einer einzelnen Platzierung mit Betriebsmittel, keine Klemme, nie bei Leserecht. Geprüft wird die eingefügte Platzierung, denn das Betriebsmittel entsteht erst beim Einfügen. */
export function shouldOpenAfterInsert(fragment: { placements: { deviceId?: string | null; terminalId?: unknown }[] }, readOnly: boolean): boolean {
  const [only] = fragment.placements;
  return !readOnly && fragment.placements.length === 1 && !!only?.deviceId && !only.terminalId;
}
