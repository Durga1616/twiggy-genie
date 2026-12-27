import { NextResponse } from 'next/server';
import { getTimeOfDaySuggestions, getUserPreferences } from '@/lib/preferences';
import { resolveUserFromRequest } from '@/lib/request-auth';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const [preferences, timeSuggestions] = await Promise.all([
    getUserPreferences(user),
    Promise.resolve(getTimeOfDaySuggestions(user)),
  ]);

  return NextResponse.json({ preferences, timeSuggestions });
}
