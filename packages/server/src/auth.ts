import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { newId, type Role } from '@voltaro/shared';
import type { Config } from './config';
import { audit, type Db } from './db';

export interface AuthUser { id: string; email: string; displayName: string; color: string; isSystemAdmin: boolean }
export interface AuthSession { user: AuthUser; csrf: string; idHash: Buffer }

const COLORS = ['#b3261e', '#1a6b3c', '#1f5fa8', '#8a5a00', '#6a3fa0', '#00696f', '#a03f6a', '#4d5b00'];
/** Wert von `Algorithm.Argon2id`; die Aufzählung ist nur zur Typprüfung vorhanden. */
const ARGON2ID = 2;
const LOCK_AFTER = 8;
const LOCK_MINUTES = 5;

const sha256 = (value: string) => createHash('sha256').update(value).digest();

export class AuthService {
  private dummyHash: Promise<string> | undefined;
  constructor(private readonly db: Db, private readonly config: Config) {}

  hashPassword(password: string): Promise<string> {
    return hash(password, { algorithm: ARGON2ID, memoryCost: this.config.ARGON2_MEMORY_KIB, timeCost: this.config.ARGON2_TIME_COST, parallelism: 1 });
  }

  async createUser(input: { email: string; displayName: string; password: string; isSystemAdmin: boolean }): Promise<string> {
    const id = newId();
    const { count } = await this.db.selectFrom('users').select((eb) => eb.fn.countAll<string>().as('count')).executeTakeFirstOrThrow();
    await this.db.insertInto('users').values({
      id, email: input.email.trim().toLowerCase(), display_name: input.displayName, password_hash: await this.hashPassword(input.password),
      is_system_admin: input.isSystemAdmin, color: COLORS[Number(count) % COLORS.length]!, disabled_at: null, locked_until: null,
    }).execute();
    return id;
  }

  /** Unbekanntes, gesperrtes und falsches Konto sind von aussen nicht unterscheidbar, auch nicht zeitlich. */
  async login(email: string, password: string): Promise<{ token: string; session: AuthSession } | null> {
    const user = await this.db.selectFrom('users').selectAll().where('email', '=', email.trim().toLowerCase()).executeTakeFirst();
    this.dummyHash ??= this.hashPassword(randomBytes(16).toString('hex'));
    const ok = await verify(user?.password_hash ?? (await this.dummyHash), password);
    if (!user || user.disabled_at || (user.locked_until && user.locked_until > new Date())) return null;
    if (!ok) {
      const { failed_logins } = await this.db.updateTable('users').set((eb) => ({ failed_logins: eb('failed_logins', '+', 1) }))
        .where('id', '=', user.id).returning('failed_logins').executeTakeFirstOrThrow();
      if (failed_logins >= LOCK_AFTER) {
        await this.db.updateTable('users').set({ locked_until: new Date(Date.now() + LOCK_MINUTES * 60_000), failed_logins: 0 }).where('id', '=', user.id).execute();
        await audit(this.db, user.id, 'login.locked');
      }
      return null;
    }
    await this.db.updateTable('users').set({ failed_logins: 0, locked_until: null }).where('id', '=', user.id).execute();
    const token = await this.startSession(user.id);
    return { token, session: (await this.session(token))! };
  }

  /** Neue Sitzung für ein bereits geprüftes Konto; liefert das Merkmal für das Cookie. */
  async startSession(userId: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    const csrf = randomBytes(24).toString('base64url');
    await this.db.insertInto('session').values({ id_hash: sha256(token), user_id: userId, csrf, expires_at: new Date(Date.now() + this.config.SESSION_TTL_HOURS * 3_600_000) }).execute();
    await audit(this.db, userId, 'login');
    return token;
  }

  session(token: string | undefined): Promise<AuthSession | null> {
    return token && token.length <= 100 ? this.sessionByHash(sha256(token)) : Promise.resolve(null);
  }

  async sessionByHash(idHash: Buffer): Promise<AuthSession | null> {
    const row = await this.db.selectFrom('session').innerJoin('users', 'users.id', 'session.user_id')
      .select(['users.id', 'users.email', 'users.display_name', 'users.color', 'users.is_system_admin', 'session.csrf'])
      .where('session.id_hash', '=', idHash).where('session.expires_at', '>', new Date()).where('users.disabled_at', 'is', null).executeTakeFirst();
    return row ? { csrf: row.csrf, idHash, user: { id: row.id, email: row.email, displayName: row.display_name, color: row.color, isSystemAdmin: row.is_system_admin } } : null;
  }

  async logout(idHash: Buffer): Promise<void> {
    await this.db.deleteFrom('session').where('id_hash', '=', idHash).execute();
  }

  /** Setzt das Passwort und beendet alle Sitzungen ausser der angegebenen. */
  async setPassword(userId: string, password: string, keep?: Buffer): Promise<void> {
    await this.db.updateTable('users').set({ password_hash: await this.hashPassword(password), failed_logins: 0, locked_until: null }).where('id', '=', userId).execute();
    let query = this.db.deleteFrom('session').where('user_id', '=', userId);
    if (keep) query = query.where('id_hash', '!=', keep);
    await query.execute();
    await audit(this.db, userId, 'password.changed');
  }

  async verifyPassword(userId: string, password: string): Promise<boolean> {
    const row = await this.db.selectFrom('users').select('password_hash').where('id', '=', userId).executeTakeFirst();
    return row ? verify(row.password_hash, password) : false;
  }

  /** Einzige Stelle, die Projektrechte bestimmt. Systemadministratoren haben ohne Mitgliedschaft keinen Zugriff. */
  async role(userId: string, projectId: string): Promise<Role | null> {
    const row = await this.db.selectFrom('project_member').innerJoin('project', 'project.id', 'project_member.project_id')
      .select('project_member.role').where('project_member.user_id', '=', userId).where('project_member.project_id', '=', projectId)
      .where('project.deleted_at', 'is', null).executeTakeFirst();
    return row?.role ?? null;
  }
}

export function csrfMatches(expected: string, given: unknown): boolean {
  if (typeof given !== 'string') return false;
  return timingSafeEqual(sha256(expected), sha256(given));
}
