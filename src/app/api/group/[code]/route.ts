import { NextResponse } from 'next/server';
import { z } from 'zod';
import { addToCart } from '@/lib/commerce';
import { getDishById, getRestaurantById } from '@/lib/dataset';
import { getGroupOrder, saveGroupOrder } from '@/lib/db';
import { validateDishForUser } from '@/lib/guardrails';
import { resolveUserFromRequest } from '@/lib/request-auth';

export const dynamic = 'force-dynamic';

const AddGroupItemSchema = z.object({
  dish_id: z.string().min(1),
  quantity: z.number().int().min(1).max(20).optional().default(1),
  added_by: z.string().min(1).max(40),
});

export async function GET(_req: Request, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params;
  const group = await getGroupOrder(code);
  if (!group) return NextResponse.json({ error: 'Group order not found' }, { status: 404 });
  return NextResponse.json({ group });
}

export async function POST(req: Request, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params;
  const group = await getGroupOrder(code);
  if (!group) return NextResponse.json({ error: 'Group order not found' }, { status: 404 });
  if (group.locked) return NextResponse.json({ error: 'Group order is locked' }, { status: 409 });

  const raw = await req.json().catch(() => null);

  // Host action: import group items into host cart for checkout
  if (raw && raw.action === 'import_to_cart') {
    const user = await resolveUserFromRequest(req);
    if (!user || user.id !== group.host_user_id) {
      return NextResponse.json({ error: 'Only the host can import group items to cart.' }, { status: 403 });
    }
    for (const item of group.items) {
      await addToCart(item.dish_id, item.quantity, user);
    }
    group.locked = true;
    await saveGroupOrder(group);
    return NextResponse.json({ ok: true, group });
  }

  const parsed = AddGroupItemSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid item payload' }, { status: 400 });
  }

  const dish = getDishById(parsed.data.dish_id);
  if (!dish) return NextResponse.json({ error: 'Dish not found' }, { status: 404 });
  const rest = getRestaurantById(dish.restaurant_id);
  if (!rest) return NextResponse.json({ error: 'Restaurant not found' }, { status: 404 });

  // Enforce the host's group diet & allergen safety guardrails for every friend!
  const check = validateDishForUser(dish, rest, {
    diet: group.diet_policy,
    allergens: group.blocked_allergens,
  });
  if (!check.allowed) {
    return NextResponse.json({ error: check.reason, code: check.code }, { status: 422 });
  }

  group.items.push({
    dish_id: dish.id,
    restaurant_id: rest.id,
    restaurant_name: rest.name,
    name: dish.name,
    unit_price: dish.price,
    quantity: parsed.data.quantity,
    veg_type: dish.veg_type,
    jain_friendly: dish.jain_friendly,
    spice_level: dish.spice_level,
    allergens: dish.allergens,
    prep_minutes: dish.prep_minutes,
    added_by: parsed.data.added_by.trim(),
    added_at: new Date().toISOString(),
  });

  await saveGroupOrder(group);
  return NextResponse.json({ group });
}
