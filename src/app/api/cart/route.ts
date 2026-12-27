import { NextResponse } from 'next/server';
import { z } from 'zod';
import { addToCart, clearCart, CommerceError, updateCartItem, viewCart } from '@/lib/commerce';
import { resolveUserFromRequest } from '@/lib/request-auth';

export const dynamic = 'force-dynamic';

const AddSchema = z.object({
  dish_id: z.string().min(1),
  quantity: z.number().int().min(1).max(50).optional().default(1),
});

const PatchSchema = z.object({
  dish_id: z.string().min(1),
  quantity: z.number().int().min(0).max(50),
});

export async function GET(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json(await viewCart(user));
}

export async function POST(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const raw = await req.json().catch(() => null);
  const parsed = AddSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid cart item payload' }, { status: 400 });
  }

  try {
    const cart = await addToCart(parsed.data.dish_id, parsed.data.quantity, user);
    return NextResponse.json(cart);
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json({ error: err.message, code: err.code, ...(err.details ?? {}) }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to add to cart' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const raw = await req.json().catch(() => null);
  const parsed = PatchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid quantity payload' }, { status: 400 });
  }

  try {
    const cart = await updateCartItem(parsed.data.dish_id, parsed.data.quantity, user);
    return NextResponse.json(cart);
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to update cart' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json(await clearCart(user));
}
