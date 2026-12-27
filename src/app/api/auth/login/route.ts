import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SESSION_COOKIE_NAME, signBearerToken, toPublicUser, verifyPassword } from '@/lib/auth';
import { getUserByEmail } from '@/lib/db';

export const dynamic = 'force-dynamic';

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  const raw = await req.json().catch(() => null);
  const parsed = LoginSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Please provide a valid email and password.' }, { status: 400 });
  }

  const user = await getUserByEmail(parsed.data.email);
  if (!user || !user.password_hash || !verifyPassword(parsed.data.password, user.password_hash)) {
    return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
  }

  const token = signBearerToken(user);
  const res = NextResponse.json({ user: toPublicUser(user), token });
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
