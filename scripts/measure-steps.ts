// Misst die Rechenschritte nach einer Verschiebung, ohne Browser:
//   npx tsx scripts/make-large.ts <Datei>
//   NODE_OPTIONS=--max-old-space-size=4096 npx tsx scripts/measure-steps.ts <Datei> [weitere Dateien]
// Verschoben wird 44-mal das 33. Symbol der 61. Seite (die ersten 4 zählen nicht); je Schritt der Median.
// Die Datei braucht mindestens 61 Seiten mit mindestens 33 Symbolen. Messwerte in PLAN.md, Abschnitt 12.
import fs from 'node:fs';
import * as S from '../packages/shared/src/index';
for (const file of process.argv.slice(2)) {
  const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(file)));
  const st = S.loadState(docs);
  const resolver = new S.ProjectResolver();
  const terminals = new Map<string, S.ProjectTerminal>();
  const extracts = new Map([...docs.pages].map(([id, d]) => [id, S.extractPage(S.readPage(d))]));
  const input = () => ({ indexDoc: docs.index, index: st.index, symbols: st.symbols, devices: st.project.devices, terminals, extracts: new Map(extracts) });
  void resolver.resolve(input()).issues;
  const [pageId, doc] = [...docs.pages][60]!;
  const ctx = { userId: 'x', now: Date.now };
  const times = new Map<string, number[]>();
  const t = <T>(name: string, fn: () => T): T => { const a = performance.now(); const r = fn(); let l = times.get(name); if (!l) times.set(name, (l = [])); l.push(performance.now() - a); return r; };
  const id = [...S.readPage(doc).placements.keys()][32]!;
  for (let i = 0; i < 44; i++) {
    S.moveElements(doc, ctx, [id], [i % 2 ? -250 : 250, 0]);
    const model = t('Seite lesen', () => S.readPage(doc));
    t('Seitenprüfung', () => S.checkPage(model, st.symbols, st.project.devices, st.index.wireColors));
    extracts.set(pageId, t('Seitenauszug', () => S.extractPage(model)));
    const project = t('Auswertung', () => resolver.resolve(input()));
    t('Hinweise', () => project.issues.length);
    t('Beschriftungen und Fortsetzungen', () => { for (const p of model.placements.keys()) project.annotations.get(p); for (const r of model.rails.keys()) project.continuation(r); });
    const routes = t('Leitungswege', () => S.wireRoutes(model, st.symbols, st.index.potentials));
    const colors = t('Farben', () => S.wireLooks(model, st.index));
    t('Kürzel', () => S.wireCodes(model, colors, routes.paths));
    t('Linienarten', () => S.wireStyles(model, st.index.potentials));
    t('Verzweigungspunkte', () => S.branchShapes(model, st.symbols, colors, routes));
  }
  console.log(file.split('/').pop(), 'Hinweise:', resolver.resolve(input()).issues.length);
  let sum = 0;
  for (const [name, l] of times) { const s = l.slice(4).sort((a, b) => a - b); const m = s[s.length >> 1]!; sum += m; console.log(`  ${name}: ${m.toFixed(1)} ms`); }
  console.log(`  Summe der Mediane: ${sum.toFixed(1)} ms`);
}
