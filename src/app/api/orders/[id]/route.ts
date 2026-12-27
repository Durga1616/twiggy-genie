import { NextResponse } from 'next/server';
import { CommerceError, trackOrder } from '@/lib/commerce';
import { resolveUserFromRequest } from '@/lib/request-auth';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await resolveUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  try {
    return NextResponse.json({ order: await trackOrder(id, user) });
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Order lookup failed' }, { status: 500 });
  }
}
