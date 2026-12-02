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

/**
 * Lage des Schnellfensters (links oben, Bildschirmpixel): unter dem Symbol, linksbündig, `gap` Abstand;
 * fehlt bis zum unteren Rand der Zeichenfläche der Platz, darüber. Danach in die Zeichenfläche `area` geklemmt (4 px Rand).
 */
export function quickMenuPos(symbol: Rect, menu: { width: number; height: number }, area: Rect, gap = 12): [number, number] {
  const edge = 4;
  const below = symbol.bottom + gap;
  const y = below + menu.height + edge <= area.bottom ? below : symbol.top - gap - menu.height;
  return [Math.max(area.left + edge, Math.min(symbol.left, area.right - menu.width - edge)), Math.max(area.top + edge, Math.min(y, area.bottom - menu.height - edge))];
}

type Rect = { left: number; top: number; right: number; bottom: number };
