import { NextResponse } from 'next/server';
import { extractBearerFromRequest, signBearerToken, toPublicUser } from '@/lib/auth';
import { resolveUserFromRequest } from '@/lib/request-auth';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ user: null }, { status: 200 });
  }
  const token = extractBearerFromRequest(req) || signBearerToken(user);
  return NextResponse.json({ user: toPublicUser(user), token });
}
