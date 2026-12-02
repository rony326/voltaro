/** Fasst Symbole der Grundbibliothek zu einem Eintrag der Auswahl zusammen. Nur Anzeige; die Symbole bleiben getrennt. */
export interface SymbolVariant { label: string; symbol: string; /** Dieselbe Ausführung mit der Option des Bauteils. */ withOption?: string }
export interface SymbolFamily { id: string; name: string; variants: SymbolVariant[]; option?: string }

const of = (...list: [label: string, id: string][]): SymbolVariant[] => list.map(([label, id]) => ({ label, symbol: `basis:${id}` }));

export const SYMBOL_FAMILIES: SymbolFamily[] = [
  { id: 'ls', name: 'Leitungsschutzschalter', variants: of(['1P', 'ls-1p'], ['1P+NT', 'ls-1p-nt'], ['2P', 'ls-2p'], ['3P', 'ls-3p'], ['3P+NT', 'ls-3p-nt'], ['4P', 'ls-4p'], ['3×1P', 'ls-3x1p']) },
  { id: 'fi', name: 'FI-Schutzschalter', variants: of(['2P', 'fi-2p'], ['4P', 'fi-4p']) },
  { id: 'fils', name: 'FI/LS-Schalter', variants: of(['2P', 'fils-2p'], ['4P', 'fils-4p']) },
  { id: 'sicherung', name: 'Sicherung', variants: of(['1P', 'sicherung'], ['1P+N', 'sicherung-2p'], ['3P', 'sicherung-3p']) },
  {
    id: 'ueberspannung', name: 'Überspannungsableiter', option: 'Meldekontakt',
    variants: of(['1P', 'ueberspannung-1p'], ['1P+N', 'ueberspannung-2p'], ['3P', 'ueberspannung-3p'], ['3P+N', 'ueberspannung-4p']).map((v) => ({ ...v, withOption: `${v.symbol}-melde` })),
  },
];
