export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
export const forbidden = () => new HttpError(403, 'forbidden', 'Dafür fehlt die Berechtigung.');
export const notFound = () => new HttpError(404, 'not-found', 'Nicht gefunden.');
