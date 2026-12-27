import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { saveGroupOrder } from '@/lib/db';
import { resolveUserFromRequest } from '@/lib/request-auth';
import type { GroupOrder } from '@/lib/types';

export const dynamic = 'force-dynamic';

const CreateGroupSchema = z.object({
  title: z.string().min(1).max(80).optional().default('Team Lunch Order'),
});

export async function POST(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const raw = await req.json().catch(() => ({}));
  const parsed = CreateGroupSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid group title' }, { status: 400 });
  }

  const code = crypto.randomBytes(3).toString('hex').toUpperCase();
  const group: GroupOrder = {
    code,
    host_user_id: user.id,
    host_name: user.name,
    city: user.city,
    title: parsed.data.title.trim(),
    diet_policy: user.diet,
    blocked_allergens: user.allergens,
    items: [],
    created_at: new Date().toISOString(),
    locked: false,
  };

  await saveGroupOrder(group);
  return NextResponse.json({ group, share_path: `/group/${code}` }, { status: 201 });
}
