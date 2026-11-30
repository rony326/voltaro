import { T, type Role } from '@voltaro/shared';

export interface User { id: string; email: string; displayName: string; color: string; isSystemAdmin: boolean }
export interface Me { user: User; csrf: string; passwordMinLength: number }
export interface ProjectInfo { id: string; name: string; offlineAllowed: boolean; role: Role }
export interface Member { id: string; displayName: string; email: string; role: Role }
export interface Account { id: string; email: string; displayName: string; isSystemAdmin: boolean; disabledAt: string | null; oidcLinked: boolean }
export interface Version { id: string; label: string; note: string; createdAt: string; createdBy: string }
export interface Revision extends Version { locationId: string; status: 'submitted' | 'approved' | 'rejected'; reason: string | null; decidedAt: string | null; decidedBy: string | null }
export interface ReviewOverview { versions: Version[]; revisions: Revision[]; locks: { locationId: string; snapshotId: string; label: string }[] }
export interface ChangeEntry { kind: string; id: string; field: string; before?: unknown; after?: unknown }
export interface ChangeRow { id: string; at: string; userName: string | null; entries: ChangeEntry[] }

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
export class NetworkError extends Error {}

let csrf = '';
export const setCsrf = (value: string) => { csrf = value; };

export async function api<R>(method: string, path: string, body?: unknown): Promise<R> {
  const binary = body instanceof Blob;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { 'x-csrf-token': csrf, ...(body === undefined ? {} : { 'content-type': binary ? 'application/zip' : 'application/json' }) },
      ...(body === undefined ? {} : { body: binary ? body : JSON.stringify(body) }),
    });
  } catch {
    throw new NetworkError(T.networkError);
  }
  if (res.status === 502 || res.status === 503 || res.status === 504) throw new NetworkError(T.networkError);
  const data = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
  // Ein vorgeschalteter Proxy liefert Fehler ohne JSON.
  if (!res.ok && data === null) throw new NetworkError(T.networkError);
  if (!res.ok) throw new ApiError(res.status, data?.code ?? 'error', data?.message ?? `Fehler ${res.status}`);
  return data as R;
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
