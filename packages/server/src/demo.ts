/** Konten und Beispielprojekt für eine Vorführumgebung. Nur über die Kommandozeile. */
import { readProjectFile, ROLE_NAMES, type Role } from '@voltaro/shared';
import type { AuthService } from './auth';
import type { Db } from './db';
import { createProject } from './projects';

export const DEMO_ACCOUNTS: { email: string; name: string; role: Role }[] = [
  { email: 'demo-admin@demo.test', name: 'Demo Admin', role: 'admin' },
  { email: 'demo-bearbeiter@demo.test', name: `Demo ${ROLE_NAMES.editor}`, role: 'editor' },
  { email: 'demo-pruefer@demo.test', name: `Demo ${ROLE_NAMES.reviewer}`, role: 'reviewer' },
  { email: 'demo-leser@demo.test', name: `Demo ${ROLE_NAMES.reader}`, role: 'reader' },
];

/** Alle Konten erhalten dasselbe Passwort; der Demo-Admin ist auch Systemadministrator. */
export async function createDemo(db: Db, auth: AuthService, password: string, minLength: number, example: Uint8Array): Promise<{ projectId: string }> {
  if (password.length < minLength) throw new Error(`Das Passwort braucht mindestens ${minLength} Zeichen.`);
  const existing = await db.selectFrom('users').select('email').where('email', 'in', DEMO_ACCOUNTS.map((a) => a.email)).execute();
  if (existing.length) throw new Error(`Das Konto ${existing[0]!.email} gibt es schon. Die Demo wird nur einmal angelegt.`);
  const file = readProjectFile(example);
  const ids = new Map<Role, string>();
  for (const a of DEMO_ACCOUNTS) ids.set(a.role, await auth.createUser({ email: a.email, displayName: a.name, password, isSystemAdmin: a.role === 'admin' }));
  const projectId = await createProject(db, file.projectName, ids.get('admin')!, file.docs);
  for (const [role, userId] of ids) if (role !== 'admin') await db.insertInto('project_member').values({ project_id: projectId, user_id: userId, role }).execute();
  return { projectId };
}
