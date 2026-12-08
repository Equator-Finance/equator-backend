/** Origins allowed when CORS_ORIGINS is unset outside production (local frontend). */
export const DEFAULT_DEV_CORS_ORIGINS = ['http://localhost:3000'];

export type CorsOrigins = string[] | '*';

/**
 * Parses the comma-separated CORS_ORIGINS allowlist shared by HTTP and the
 * Socket.IO gateway. `*` must be set explicitly to allow every origin.
 */
export function parseCorsOrigins(raw: string | undefined): CorsOrigins {
  const origins = (raw ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (origins.includes('*')) return '*';
  return origins.length > 0 ? origins : DEFAULT_DEV_CORS_ORIGINS;
}

/**
 * True when a request's Origin header may connect. Requests without an Origin
 * (non-browser clients) are allowed; CORS only constrains browsers, so those are
 * covered by rate limiting instead.
 */
export function isOriginAllowed(origin: string | undefined, allowed: CorsOrigins): boolean {
  if (!origin || allowed === '*') return true;
  return allowed.includes(origin.replace(/\/+$/, ''));
}
