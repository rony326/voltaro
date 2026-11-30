import { sql } from 'kysely';
import { newId, type SymbolDef } from '@voltaro/shared';
import type { Db } from './db';

export interface LibraryInfo { id: string; projectId: string | null; name: string; source: string; symbols: number }
export const PAGE_SIZE = 100;

export class LibraryService {
  constructor(private readonly db: Db) {}

  async list(projectId: string | null): Promise<LibraryInfo[]> {
    const rows = await this.db.selectFrom('library').leftJoin('library_symbol', 'library_symbol.library_id', 'library.id')
      .select(['library.id', 'library.project_id as projectId', 'library.name', 'library.source', (eb) => eb.fn.count<string>('library_symbol.symbol_id').as('symbols')])
      .where((eb) => (projectId ? eb.or([eb('library.project_id', 'is', null), eb('library.project_id', '=', projectId)]) : eb('library.project_id', 'is', null)))
      .groupBy('library.id').orderBy('library.name').execute();
    return rows.map((r) => ({ ...r, symbols: Number(r.symbols) }));
  }

  find(id: string) { return this.db.selectFrom('library').selectAll().where('id', '=', id).executeTakeFirst(); }

  async create(input: { name: string; projectId: string | null; source: string; symbols?: SymbolDef[]; report?: unknown; replaceSource?: boolean }): Promise<string> {
    const id = newId();
    await this.db.transaction().execute(async (tx) => {
      // Ein erneuter Import ersetzt die frühere Fassung in einem Zug.
      if (input.replaceSource) await tx.deleteFrom('library').where('source', '=', input.source).where('project_id', 'is', null).execute();
      await tx.insertInto('library').values({ id, project_id: input.projectId, name: input.name, source: input.source, report: input.report ? JSON.stringify(input.report) : null }).execute();
      const rows = new Map((input.symbols ?? []).map((s) => [s.id, { library_id: id, symbol_id: s.id, version: s.version, name: s.name, category: s.category, data: JSON.stringify(s) }]));
      const list = [...rows.values()];
      for (let i = 0; i < list.length; i += 500) await tx.insertInto('library_symbol').values(list.slice(i, i + 500)).execute();
    });
    return id;
  }

  async remove(id: string): Promise<void> { await this.db.deleteFrom('library').where('id', '=', id).execute(); }

  async search(libraryId: string, query: { q?: string | undefined; category?: string | undefined; offset: number }) {
    let base = this.db.selectFrom('library_symbol').where('library_id', '=', libraryId);
    if (query.category) base = base.where('category', '=', query.category);
    for (const word of (query.q ?? '').split(/\s+/).filter(Boolean).slice(0, 6)) {
      const like = `%${word.replace(/[\\%_]/g, '\\$&')}%`;
      base = base.where((eb) => eb.or([eb('name', 'ilike', like), eb('category', 'ilike', like)]));
    }
    const { total } = await base.select((eb) => eb.fn.countAll<string>().as('total')).executeTakeFirstOrThrow();
    const rows = await base.select('data').orderBy('category').orderBy('name').orderBy('symbol_id').limit(PAGE_SIZE).offset(query.offset).execute();
    return { total: Number(total), symbols: rows.map((r) => r.data as SymbolDef) };
  }

  async categories(libraryId: string): Promise<string[]> {
    return (await this.db.selectFrom('library_symbol').select('category').distinct().where('library_id', '=', libraryId).orderBy('category').limit(2000).execute()).map((r) => r.category);
  }

  async all(libraryId: string): Promise<SymbolDef[]> {
    return (await this.db.selectFrom('library_symbol').select('data').where('library_id', '=', libraryId).orderBy('symbol_id').execute()).map((r) => r.data as SymbolDef);
  }

  /** Speichert ein Symbol. Geänderter Inhalt erhält eine neue Version, damit bestehende Pläne unverändert bleiben. */
  async save(libraryId: string, symbol: SymbolDef): Promise<number> {
    return this.db.transaction().execute(async (tx) => {
      // Sperrt die Bibliothek, damit gleichzeitiges Speichern nicht dieselbe Version vergibt.
      await sql`select 1 from library where id = ${libraryId} for update`.execute(tx);
      const old = await tx.selectFrom('library_symbol').select(['version', 'data']).where('library_id', '=', libraryId).where('symbol_id', '=', symbol.id).executeTakeFirst();
      const content = (s: SymbolDef) => JSON.stringify({ ...s, version: 0 }, (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
      if (old && content(old.data as SymbolDef) === content(symbol)) return old.version;
      const version = old ? old.version + 1 : symbol.version;
      const row = { version, name: symbol.name, category: symbol.category, data: JSON.stringify({ ...symbol, version }) };
      await tx.insertInto('library_symbol').values({ library_id: libraryId, symbol_id: symbol.id, ...row })
        .onConflict((c) => c.columns(['library_id', 'symbol_id']).doUpdateSet(row)).execute();
      return version;
    });
  }

  async removeSymbol(libraryId: string, symbolId: string): Promise<void> {
    await this.db.deleteFrom('library_symbol').where('library_id', '=', libraryId).where('symbol_id', '=', symbolId).execute();
  }
}
