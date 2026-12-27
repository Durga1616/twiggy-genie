import { NextResponse } from 'next/server';
import { CommerceError, searchRestaurants } from '@/lib/commerce';
import { getCityDefaults } from '@/lib/geo';
import { normalizeDiet } from '@/lib/guardrails';
import { resolveUserFromRequest } from '@/lib/request-auth';
import type { UserProfile } from '@/lib/types';

export const dynamic = 'force-dynamic';

function makeGuestProfile(cityParam?: string | null): UserProfile {
  const c = getCityDefaults(cityParam || 'Bengaluru');
  return {
    id: 'guest',
    email: 'guest@twiggy.local',
    name: 'Guest',
    password_hash: '',
    address: c.defaultAddress,
    city: c.city,
    lat: c.lat,
    lng: c.lng,
    diet: 'nonveg',
    allergens: [],
    budget: 500,
    is_eval: false,
    created_at: new Date().toISOString(),
  };
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const user = (await resolveUserFromRequest(req)) ?? makeGuestProfile(url.searchParams.get('city'));
    const sp = url.searchParams;

    const result = searchRestaurants(
      {
        city: sp.get('city') || undefined,
        cuisine: sp.get('cuisine') || undefined,
        query: sp.get('q') || sp.get('query') || undefined,
        veg_only: sp.get('veg') === 'true' || sp.get('veg_only') === 'true',
        diet: sp.get('diet') ? normalizeDiet(sp.get('diet')) : undefined,
        max_price: sp.get('max_price') ? Number(sp.get('max_price')) : undefined,
        min_rating: sp.get('min_rating') ? Number(sp.get('min_rating')) : undefined,
        max_eta: sp.get('max_eta') ? Number(sp.get('max_eta')) : undefined,
        open_only: sp.get('open_only') === 'true',
        limit: sp.get('limit') ? Number(sp.get('limit')) : 40,
      },
      user
    );

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}
