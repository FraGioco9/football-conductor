import { ApiError } from './errors.ts';

/** Explicit server configured origin; neither Host nor forwarded headers confer trust. */
export function requireMutationOrigin(requestOrigin: string | null, configuredOrigin: string): void {
  let trusted: URL;
  try {
    trusted=new URL(configuredOrigin);
  } catch {
    throw new ApiError(503, 'admin_unavailable');
  }
  if (!['http:','https:'].includes(trusted.protocol) || trusted.username || trusted.password ||
      trusted.search || trusted.hash || trusted.pathname!=='/' || trusted.origin!==configuredOrigin)
    throw new ApiError(503, 'admin_unavailable');
  if (!requestOrigin || requestOrigin==='null' || requestOrigin!==trusted.origin)
    throw new ApiError(403, 'origin_forbidden');
}
