/**
 * Verweise, Kontaktspiegel und projektweite Prüfungen: einziger Eingang. Die Teile liegen unter `refs/`
 * (Entwurf `docs/superpowers/specs/2026-12-02-code-aufbau-design.md`):
 * `extract` Seitenauszug, `types` gemeinsame Typen, `resolver` schrittweise Auswertung je Seite, `context` gemeinsame
 * Grundlage, `rails` Schienen, `wires` Leitungen und Adern, `annotations` Beschriftungen, `issues` Prüfungen,
 * `renumber` Neunummerieren und Geräteauswahl.
 */
export { EXTRACT_VERSION, extractPage, extractSchema, readExtracts, type PageExtract } from './refs/extract';
export {
  linkValue, parseRef, qualifiedRef, refFormat,
  type Annotation, type CoreEnd, type CoreUse, type Located, type Project, type ProjectDevice, type ProjectRail, type ProjectTerminal, type PotentialUse,
  type RailContinuation, type RailEnd, type RailTap, type RefFormat, type ResolveInput, type WireEnd, type WireGoal,
} from './refs/types';
export { ProjectResolver, resolveProject } from './refs/resolver';
export { deviceChoices, planRenumber, sortedPotentials, type Renumbering } from './refs/renumber';
