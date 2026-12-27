import { NextResponse } from 'next/server';
import { CommerceError, getMenuForUser } from '@/lib/commerce';
import { getCityDefaults } from '@/lib/geo';
import { resolveUserFromRequest } from '@/lib/request-auth';
import type { UserProfile } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const url = new URL(req.url);
    const sp = url.searchParams;
    const authUser = await resolveUserFromRequest(req);
    const c = getCityDefaults('Bengaluru');
    const user: UserProfile = authUser ?? {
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

    const result = getMenuForUser(
      {
        restaurant_id: id,
        query: sp.get('q') || undefined,
        max_price: sp.get('max_price') ? Number(sp.get('max_price')) : undefined,
        min_spice: sp.get('min_spice') ? Number(sp.get('min_spice')) : undefined,
        max_spice: sp.get('max_spice') ? Number(sp.get('max_spice')) : undefined,
        veg_only: sp.get('veg_only') === 'true',
        jain_only: sp.get('jain_only') === 'true',
        safe_only: sp.get('safe_only') === 'true',
      },
      user
    );

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to load menu' }, { status: 500 });
  }
}
