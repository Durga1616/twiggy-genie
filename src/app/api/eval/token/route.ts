import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { signBearerToken, toPublicUser } from '@/lib/auth';
import { saveUser } from '@/lib/db';
import { getCityDefaults } from '@/lib/geo';
import { normalizeAllergens, normalizeDiet } from '@/lib/guardrails';
import type { UserProfile } from '@/lib/types';

export const dynamic = 'force-dynamic';

const EvalTokenSchema = z.object({
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional().default('nonveg'),
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().optional().default('Bengaluru'),
  budget: z.number().positive().optional().default(500),
  address: z.string().optional(),
  name: z.string().optional(),
});

/**
 * REQUIRED CONTRACT:
 * POST /api/eval/token
 * Body: {"diet": "veg"|"jain"|"eggetarian"|"nonveg", "allergens": [...], "city": "...", "budget": 500}
 * Creates a fresh isolated user with that profile and returns {"token": "..."} usable as MCP bearer token.
 */
export async function POST(req: Request) {
  try {
    const raw = await req.json().catch(() => ({}));
    const parsed = EvalTokenSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid profile payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { diet, allergens, city, budget, address, name } = parsed.data;
    const cityDef = getCityDefaults(city);
    const id = `usr_eval_${crypto.randomBytes(6).toString('hex')}`;

    const user: UserProfile = {
      id,
      email: `${id}@eval.twiggy.local`,
      name: name || `Eval User (${cityDef.city})`,
      password_hash: '',
      address: address?.trim() || cityDef.defaultAddress,
      city: cityDef.city,
      lat: cityDef.lat,
      lng: cityDef.lng,
      diet: normalizeDiet(diet),
      allergens: normalizeAllergens(allergens),
      budget: Math.round(budget),
      is_eval: true,
      created_at: new Date().toISOString(),
    };

    await saveUser(user);
    const token = signBearerToken(user);

    return NextResponse.json(
      {
        token,
        user: toPublicUser(user),
      },
      {
        status: 201,
        headers: { 'Access-Control-Allow-Origin': '*' },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create eval token' },
      { status: 500 }
    );
  }
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}
