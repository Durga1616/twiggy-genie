import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hashPassword, SESSION_COOKIE_NAME, signBearerToken, toPublicUser } from '@/lib/auth';
import { getUserByEmail, saveUser } from '@/lib/db';
import { getCityDefaults } from '@/lib/geo';
import { normalizeAllergens, normalizeDiet } from '@/lib/guardrails';
import type { UserProfile } from '@/lib/types';

export const dynamic = 'force-dynamic';

const SignupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(1).max(80),
  city: z.string().optional().default('Bengaluru'),
  address: z.string().optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional().default('veg'),
  allergens: z.array(z.string()).optional().default([]),
  budget: z.number().positive().max(50000).optional().default(500),
});

export async function POST(req: Request) {
  const raw = await req.json().catch(() => null);
  const parsed = SignupSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid signup details', details: parsed.error.flatten() }, { status: 400 });
  }

  const existing = await getUserByEmail(parsed.data.email);
  if (existing) {
    return NextResponse.json({ error: 'An account with this email already exists.' }, { status: 409 });
  }

  const cityDef = getCityDefaults(parsed.data.city);
  const user: UserProfile = {
    id: `usr_${crypto.randomBytes(6).toString('hex')}`,
    email: parsed.data.email.trim().toLowerCase(),
    name: parsed.data.name.trim(),
    password_hash: hashPassword(parsed.data.password),
    city: cityDef.city,
    lat: cityDef.lat,
    lng: cityDef.lng,
    address: parsed.data.address?.trim() || cityDef.defaultAddress,
    diet: normalizeDiet(parsed.data.diet),
    allergens: normalizeAllergens(parsed.data.allergens),
    budget: Math.round(parsed.data.budget),
    is_eval: false,
    created_at: new Date().toISOString(),
  };

  await saveUser(user);
  const token = signBearerToken(user);
  const res = NextResponse.json({ user: toPublicUser(user), token }, { status: 201 });
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
