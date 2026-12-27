import crypto from 'node:crypto';
import type { Diet, PublicUserProfile, UserProfile } from './types';
import { getCityDefaults } from './geo';
import { normalizeAllergens, normalizeDiet } from './guardrails';

const DEV_FALLBACK_SECRET = 'twiggy-genie-dev-secret-change-in-production-2026';

function getSecret(): string {
  return process.env.TOKEN_SECRET || process.env.AUTH_SECRET || DEV_FALLBACK_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export interface TokenPayload {
  sub: string;
  email: string;
  name: string;
  diet: Diet;
  allergens: string[];
  city: string;
  budget: number;
  address: string;
  is_eval: boolean;
  iat: number;
  exp: number;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padLen = (4 - (input.length % 4)) % 4;
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function signBearerToken(user: PublicUserProfile | UserProfile, ttlSeconds = 60 * 60 * 24 * 30): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: TokenPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    diet: user.diet,
    allergens: user.allergens,
    city: user.city,
    budget: user.budget,
    address: user.address,
    is_eval: user.is_eval,
    iat: now,
    exp: now + ttlSeconds,
  };
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', getSecret())
    .update(`${header}.${body}`)
    .digest();
  return `${header}.${body}.${base64UrlEncode(sig)}`;
}

export function verifyBearerToken(token: string): TokenPayload | null {
  try {
    const parts = token.trim().split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = base64UrlEncode(
      crypto.createHmac('sha256', getSecret()).update(`${header}.${body}`).digest()
    );
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(base64UrlDecode(body)) as TokenPayload;
    if (!payload.sub || typeof payload.exp !== 'number') return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function toPublicUser(user: UserProfile): PublicUserProfile {
  const { password_hash: _ignored, ...pub } = user;
  return pub;
}

export function buildUserFromTokenPayload(payload: TokenPayload): UserProfile {
  const cityDef = getCityDefaults(payload.city);
  return {
    id: payload.sub,
    email: payload.email || `${payload.sub}@eval.twiggy.local`,
    name: payload.name || 'Eval User',
    password_hash: '',
    address: payload.address || cityDef.defaultAddress,
    city: cityDef.city,
    lat: cityDef.lat,
    lng: cityDef.lng,
    diet: normalizeDiet(payload.diet),
    allergens: normalizeAllergens(payload.allergens),
    budget: typeof payload.budget === 'number' && payload.budget > 0 ? payload.budget : 500,
    is_eval: Boolean(payload.is_eval),
    created_at: new Date(payload.iat * 1000).toISOString(),
  };
}

export const SESSION_COOKIE_NAME = 'twiggy_session';

export function extractBearerFromRequest(req: Request): string | null {
  const auth = req.headers.get('authorization') || req.headers.get('Authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const t = auth.slice(7).trim();
    if (t) return t;
  }
  const cookieHeader = req.headers.get('cookie') || '';
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE_NAME}=([^;]+)`));
  if (match && match[1]) {
    return decodeURIComponent(match[1]);
  }
  return null;
}
