import { NextResponse } from 'next/server';
import { cancelOrder, CommerceError } from '@/lib/commerce';
import { resolveUserFromRequest } from '@/lib/request-auth';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await resolveUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as { reason?: string };

  try {
    return NextResponse.json({ order: await cancelOrder(id, user, body.reason) });
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Cancel failed' }, { status: 500 });
  }
}
