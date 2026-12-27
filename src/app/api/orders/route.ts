import { NextResponse } from 'next/server';
import { z } from 'zod';
import { CommerceError, getUserOrders, placeOrder } from '@/lib/commerce';
import { resolveUserFromRequest } from '@/lib/request-auth';

export const dynamic = 'force-dynamic';

const PlaceOrderSchema = z.object({
  confirmation_id: z.string().min(1),
  confirm_high_value: z.boolean().optional().default(false),
});

export async function GET(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ orders: await getUserOrders(user) });
}

export async function POST(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const raw = await req.json().catch(() => null);
  const parsed = PlaceOrderSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'confirmation_id is required. Call POST /api/orders/preview first.' },
      { status: 400 }
    );
  }

  try {
    const order = await placeOrder(parsed.data.confirmation_id, user, parsed.data.confirm_high_value);
    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Order placement failed' }, { status: 500 });
  }
}
