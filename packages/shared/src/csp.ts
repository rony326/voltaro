/** Strikte Richtlinie: nur eigene Herkunft. Muss mit deploy/nginx.conf übereinstimmen (Test). */
export const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
