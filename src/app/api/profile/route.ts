import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SESSION_COOKIE_NAME, signBearerToken, toPublicUser } from '@/lib/auth';
import { saveUser } from '@/lib/db';
import { getCityDefaults } from '@/lib/geo';
import { normalizeAllergens, normalizeDiet } from '@/lib/guardrails';
import { resolveUserFromRequest } from '@/lib/request-auth';

export const dynamic = 'force-dynamic';

const UpdateProfileSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  city: z.string().optional(),
  address: z.string().min(3).max(250).optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.number().positive().max(50000).optional(),
});

export async function GET(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ profile: toPublicUser(user) });
}

export async function PATCH(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const raw = await req.json().catch(() => null);
  const parsed = UpdateProfileSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid profile update', details: parsed.error.flatten() }, { status: 400 });
  }

  const cityDef = parsed.data.city ? getCityDefaults(parsed.data.city) : { city: user.city, lat: user.lat, lng: user.lng, defaultAddress: user.address };

  const updated = {
    ...user,
    name: parsed.data.name?.trim() ?? user.name,
    city: cityDef.city,
    lat: cityDef.lat,
    lng: cityDef.lng,
    address: parsed.data.address?.trim() ?? (parsed.data.city && parsed.data.city !== user.city ? cityDef.defaultAddress : user.address),
    diet: parsed.data.diet ? normalizeDiet(parsed.data.diet) : user.diet,
    allergens: parsed.data.allergens ? normalizeAllergens(parsed.data.allergens) : user.allergens,
    budget: parsed.data.budget ? Math.round(parsed.data.budget) : user.budget,
  };

  await saveUser(updated);
  const newToken = signBearerToken(updated);
  const res = NextResponse.json({ profile: toPublicUser(updated), token: newToken });
  res.cookies.set(SESSION_COOKIE_NAME, newToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
