'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Flame, ReceiptText, ShieldCheck, Store, User, LogIn } from 'lucide-react';
import type { PublicUserProfile } from '@/lib/types';

interface NavbarProps {
  user: PublicUserProfile | null;
  onOpenAuth: () => void;
  cartCount?: number;
}

export function Navbar({ user, onOpenAuth }: NavbarProps) {
  const pathname = usePathname();

  const navLinks = [
    { href: '/', label: 'Genie Chat', icon: Flame },
    { href: '/restaurants', label: 'Restaurants', icon: Store },
    { href: '/orders', label: 'Orders', icon: ReceiptText },
    { href: '/profile', label: 'Profile & MCP', icon: User },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-sm shadow-orange-200 transition group-hover:scale-105">
              <Flame className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-1.5 text-base font-bold tracking-tight text-stone-900">
                Twiggy
                <span className="rounded-full bg-orange-100 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700">
                  MCP
                </span>
              </div>
              <div className="text-[11px] font-medium text-stone-500">with Genie AI</div>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {navLinks.map(({ href, label, icon: Icon }) => {
              const active = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    active
                      ? 'bg-orange-50 text-orange-700'
                      : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          {user ? (
            <>
              <div className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 sm:flex">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span className="capitalize">{user.diet}</span>
                {user.allergens.length > 0 && (
                  <span className="text-emerald-700">• No {user.allergens.join(', ')}</span>
                )}
                <span className="text-emerald-600">• {user.city}</span>
              </div>
              <Link
                href="/profile"
                className="flex items-center gap-2 rounded-full border border-[var(--border)] bg-white px-3 py-1.5 text-sm font-medium text-stone-800 shadow-xs transition hover:border-orange-300"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-orange-100 text-xs font-bold text-orange-700">
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden max-w-[100px] truncate sm:inline">{user.name}</span>
              </Link>
            </>
          ) : (
            <button
              onClick={onOpenAuth}
              className="flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--accent-hover)]"
            >
              <LogIn className="h-4 w-4" />
              Sign In
            </button>
          )}
        </div>
      </div>

      {/* Mobile bottom nav */}
      <nav className="flex items-center justify-around border-t border-[var(--border)] bg-white px-2 py-1.5 md:hidden">
        {navLinks.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={`flex flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[11px] font-medium ${
                active ? 'text-orange-600' : 'text-stone-500'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label.split(' ')[0]}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
