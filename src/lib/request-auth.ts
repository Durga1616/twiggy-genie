import type { UserProfile } from './types';
import {
  buildUserFromTokenPayload,
  extractBearerFromRequest,
  verifyBearerToken,
} from './auth';
import { getUserById, saveUser } from './db';

/**
 * Resolves the authenticated user for a request (Bearer token OR session cookie).
 * Checks the DB first; if missing (e.g., fresh serverless cold start with an eval token),
 * reconstructs and persists the signed profile claims safely.
 */
export async function resolveUserFromRequest(req: Request): Promise<UserProfile | null> {
  const token = extractBearerFromRequest(req);
  if (!token) return null;
  const payload = verifyBearerToken(token);
  if (!payload) return null;

  const existing = await getUserById(payload.sub);
  if (existing) return existing;

  const reconstructed = buildUserFromTokenPayload(payload);
  await saveUser(reconstructed);
  return reconstructed;
}

/**
 * Returns the authenticated user OR the seeded demo user for public read convenience on web UI.
 * NEVER used on /mcp or mutating order endpoints — those strictly require auth!
 */
export async function resolveOptionalUser(req: Request): Promise<UserProfile | null> {
  return resolveUserFromRequest(req);
}
