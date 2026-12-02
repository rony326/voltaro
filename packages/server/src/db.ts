import { Kysely, PostgresDialect, sql, type ColumnType, type Generated } from 'kysely';
import pg from 'pg';
import type { Role } from '@voltaro/shared';

type Json = ColumnType<unknown, string, string>;
export interface Database {
  users: { id: string; email: string; display_name: string; password_hash: string; is_system_admin: boolean; color: string; disabled_at: Date | null; failed_logins: Generated<number>; locked_until: Date | null; created_at: Generated<Date>; oidc_issuer: ColumnType<string | null, string | null | undefined, string | null>; oidc_subject: ColumnType<string | null, string | null | undefined, string | null> };
  session: { id_hash: Buffer; user_id: string; csrf: string; created_at: Generated<Date>; expires_at: Date };
  project: { id: string; name: string; offline_allowed: Generated<boolean>; created_by: string; created_at: Generated<Date>; deleted_at: Date | null };
  project_member: { project_id: string; user_id: string; role: Role };
  doc_state: { doc_name: string; project_id: string; data: Buffer; updated_at: Generated<Date> };
  doc_update: { id: Generated<string>; doc_name: string; project_id: string; data: Buffer; user_id: string | null; created_at: Generated<Date> };
  change_log: { id: Generated<string>; project_id: string; doc_name: string; user_id: string | null; at: Generated<Date>; entries: Json };
  library: { id: string; project_id: string | null; name: string; source: string; report: ColumnType<unknown, string | null, string | null>; created_at: Generated<Date> };
  library_symbol: { library_id: string; symbol_id: string; version: number; name: string; category: string; data: Json };
  comment: { id: string; project_id: string; page_id: string; element_id: string | null; body: string; author_id: string; created_at: Generated<Date>; done_by: ColumnType<string | null, string | null | undefined, string | null>; done_at: ColumnType<Date | null, Date | null | undefined, Date | null> };
  snapshot: {
    id: string; project_id: string; kind: 'version' | 'revision'; location_id: ColumnType<string | null, string | null | undefined, never>; label: string; note: string; data: Buffer; sha256: string;
    digest: ColumnType<string | null, string | null | undefined, never>; pdf: ColumnType<Buffer | null, Buffer | null | undefined, Buffer | null>; pdf_sha256: ColumnType<string | null, string | null | undefined, string | null>;
    status: ColumnType<'submitted' | 'approved' | 'rejected' | null, 'submitted' | null | undefined, 'approved' | 'rejected'>; reason: ColumnType<string | null, string | null | undefined, string | null>;
    created_by: string; created_at: Generated<Date>; decided_by: ColumnType<string | null, string | null | undefined, string | null>; decided_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
  };
  location_lock: { project_id: string; location_id: string; snapshot_id: string; lock: Json };
  share_link: { id: string; project_id: string; location_id: string; token: string; created_by: string; created_at: Generated<Date>; revoked_at: ColumnType<Date | null, Date | null | undefined, Date | null>; last_used_at: ColumnType<Date | null, Date | null | undefined, Date | null> };
  audit_log: { id: Generated<string>; at: Generated<Date>; user_id: string | null; action: string; detail: Json };
}
export type Db = Kysely<Database>;

export function createDb(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 20 });
  // Ohne Listener beendet ein Verbindungsabbruch den Prozess: im Leerlauf am Pool, belegt an der Verbindung selbst.
  const lost = (error: Error) => console.error('Datenbankverbindung verloren:', error.message);
  pool.on('error', lost);
  pool.on('connect', (client) => client.on('error', lost));
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
}

const MIGRATIONS: { id: string; up: string }[] = [
  {
    id: '001_grundlage',
    up: `
    create table users (
      id uuid primary key, email text not null unique check (email = lower(email)), display_name text not null,
      password_hash text not null, is_system_admin boolean not null, color text not null,
      disabled_at timestamptz, failed_logins int not null default 0, locked_until timestamptz,
      created_at timestamptz not null default now());
    create table session (
      id_hash bytea primary key, user_id uuid not null references users on delete cascade, csrf text not null,
      created_at timestamptz not null default now(), expires_at timestamptz not null);
    create index on session (user_id);
    create table project (
      id uuid primary key, name text not null, offline_allowed boolean not null default true,
      created_by uuid not null references users, created_at timestamptz not null default now(), deleted_at timestamptz);
    create table project_member (
      project_id uuid not null references project on delete cascade, user_id uuid not null references users on delete cascade,
      role text not null check (role in ('admin','editor','reviewer','reader')), primary key (project_id, user_id));
    create index on project_member (user_id);
    create table doc_state (
      doc_name text primary key, project_id uuid not null references project on delete cascade, data bytea not null,
      updated_at timestamptz not null default now());
    create table doc_update (
      id bigserial primary key, doc_name text not null, project_id uuid not null references project on delete cascade,
      data bytea not null, user_id uuid references users, created_at timestamptz not null default now());
    create index on doc_update (doc_name, id);
    create table change_log (
      id bigserial primary key, project_id uuid not null references project on delete cascade, doc_name text not null,
      user_id uuid references users, at timestamptz not null default now(), entries jsonb not null);
    create index on change_log (project_id, id);
    create table audit_log (
      id bigserial primary key, at timestamptz not null default now(), user_id uuid references users, action text not null, detail jsonb not null);`,
  },
  {
    id: '002_bibliotheken',
    up: `
    create table library (
      id uuid primary key, project_id uuid references project on delete cascade, name text not null, source text not null,
      report jsonb, created_at timestamptz not null default now());
    create index on library (project_id);
    create table library_symbol (
      library_id uuid not null references library on delete cascade, symbol_id text not null, version int not null,
      name text not null, category text not null, data jsonb not null, primary key (library_id, symbol_id));
    create index on library_symbol (library_id, category, name);`,
  },
  {
    id: '003_pruefung',
    up: `
    create table comment (
      id uuid primary key, project_id uuid not null references project on delete cascade, page_id uuid not null, element_id uuid,
      body text not null, author_id uuid not null references users, created_at timestamptz not null default now(),
      done_by uuid references users, done_at timestamptz);
    create index on comment (project_id, created_at);
    create table snapshot (
      id uuid primary key, project_id uuid not null references project on delete cascade, kind text not null check (kind in ('version','revision')),
      location_id uuid, label text not null, note text not null, data bytea not null, sha256 text not null, digest text,
      pdf bytea, pdf_sha256 text, status text check (status in ('submitted','approved','rejected')), reason text,
      created_by uuid not null references users, created_at timestamptz not null default now(),
      decided_by uuid references users, decided_at timestamptz,
      check ((kind = 'revision') = (location_id is not null and status is not null and digest is not null)));
    create index on snapshot (project_id, created_at);
    create unique index on snapshot (project_id, location_id) where status = 'submitted';
    create unique index on snapshot (project_id, location_id, label) where status = 'approved';
    create table location_lock (
      project_id uuid not null references project on delete cascade, location_id uuid not null,
      snapshot_id uuid not null references snapshot, lock jsonb not null, primary key (project_id, location_id));
    -- Freigegebene Revisionen haben keinen Änderungspfad, auch nicht an der Datenbankschnittstelle des Programms vorbei.
    create function snapshot_frozen() returns trigger language plpgsql as 'begin
      if old.status = ''approved'' then raise exception ''Freigegebene Revisionen sind unveränderlich''; end if;
      if tg_op = ''DELETE'' then return old; end if;
      return new;
    end';
    create trigger snapshot_frozen before update or delete on snapshot for each row execute function snapshot_frozen();`,
  },
  {
    id: '004_oidc',
    up: `
    alter table users add column oidc_issuer text, add column oidc_subject text,
      add check ((oidc_issuer is null) = (oidc_subject is null));
    create unique index on users (oidc_issuer, oidc_subject);`,
  },
  {
    id: '005_freigabelink',
    up: `
    create table share_link (
      id uuid primary key, project_id uuid not null references project on delete cascade, location_id uuid not null,
      token text not null unique, created_by uuid not null references users, created_at timestamptz not null default now(),
      revoked_at timestamptz, last_used_at timestamptz);
    create unique index on share_link (project_id, location_id) where revoked_at is null;`,
  },
];

export async function migrateDb(db: Db): Promise<string[]> {
  return db.transaction().execute(async (tx) => {
    await sql`select pg_advisory_xact_lock(727001)`.execute(tx);
    await sql`create table if not exists schema_migration (id text primary key, applied_at timestamptz not null default now())`.execute(tx);
    const done = new Set((await sql<{ id: string }>`select id from schema_migration`.execute(tx)).rows.map((r) => r.id));
    const applied: string[] = [];
    for (const m of MIGRATIONS) {
      if (done.has(m.id)) continue;
      await sql.raw(m.up).execute(tx);
      await sql`insert into schema_migration (id) values (${m.id})`.execute(tx);
      applied.push(m.id);
    }
    return applied;
  });
}

export async function audit(db: Db, userId: string | null, action: string, detail: Record<string, unknown> = {}): Promise<void> {
  await db.insertInto('audit_log').values({ user_id: userId, action, detail: JSON.stringify(detail) }).execute();
}
