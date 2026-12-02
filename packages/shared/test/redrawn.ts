/** Nach dem kompakten Look nach Vorlage des Auftraggebers neu gezeichnet (02.12.2026; Schutzorgane, Taster mit «E»): eine Version mehr. */
export const REDRAWN = new Set(['ls-1p', 'ls-3p', 'ls-1p-nt', 'ls-3p-nt', 'ls-3x1p', 'fi-2p', 'fi-4p', 'fils-2p', 'fils-4p', 'taster-s', 'taster-oe'].map((id) => `basis:${id}`));
/** Erwartete Version eines Grundsymbols gegenüber dem Stand vor dem kompakten Look. */
export const lookVersion = (id: string, before: number) => before + (REDRAWN.has(id) ? 2 : 1);
