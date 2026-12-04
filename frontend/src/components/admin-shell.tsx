'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import useSWR from 'swr';
import { BarChart3, Building2, LayoutDashboard, LogOut, Menu, QrCode, Settings, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, fetcher } from '@/lib/api';
import type { Kpis, SessionUser, WaSnapshot } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Spinner } from '@/components/ui/misc';

const NAV = [
  { href: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/admin/workers', label: 'Schilders & rooster', icon: Users },
  { href: '/admin/sites', label: 'Adressen', icon: Building2 },
  { href: '/admin/reports', label: 'Rapporten', icon: BarChart3 },
  { href: '/admin/whatsapp', label: 'WhatsApp ulash (QR)', icon: QrCode },
  { href: '/admin/settings', label: 'Instellingen & AI', icon: Settings },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const { data: me, error } = useSWR<{ user: SessionUser }>('/auth/me', fetcher);
  const { data: wa } = useSWR<WaSnapshot>(me?.user.role === 'ADMIN' ? '/admin/whatsapp/status' : null, fetcher, {
    refreshInterval: 15_000,
  });
  // Poll KPIs app-wide so a new Extra request shows a toast on every admin page.
  const { data: kpis } = useSWR<Kpis>(me?.user.role === 'ADMIN' ? '/admin/dashboard/kpis' : null, fetcher, {
    refreshInterval: 10_000,
  });
  const lastPending = useRef<number | null>(null);

  useEffect(() => {
    if (error) router.replace('/admin');
    else if (me && me.user.role !== 'ADMIN') router.replace('/');
  }, [me, error, router]);

  useEffect(() => {
    const onUnauthorized = () => router.replace('/admin');
    window.addEventListener('arko:unauthorized', onUnauthorized);
    return () => window.removeEventListener('arko:unauthorized', onUnauthorized);
  }, [router]);

  useEffect(() => {
    if (!kpis) return;
    if (lastPending.current !== null && kpis.pendingExtras > lastPending.current) {
      toast.warning('Nieuwe Extra-aanvraag', {
        description: 'Een schilder vraagt Extra aan. Bekijk het dashboard.',
        action: { label: 'Bekijken', onClick: () => router.push('/admin/dashboard') },
      });
    }
    lastPending.current = kpis.pendingExtras;
  }, [kpis, router]);

  useEffect(() => setOpen(false), [pathname]);

  async function logout() {
    await api.post('/auth/logout').catch(() => undefined);
    router.replace('/admin');
  }

  if (!me || me.user.role !== 'ADMIN') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  const waOk = wa?.status === 'CONNECTED';
  const sidebar = (
    <nav className="flex h-full flex-col gap-1 p-4">
      <div className="mb-6 flex items-center gap-3 px-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary font-black text-white">A</div>
        <div>
          <div className="font-bold leading-tight">ARKO</div>
          <div className="text-xs text-muted-foreground">Schildersbedrijf</div>
        </div>
      </div>
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
              active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            <Icon className="h-4 w-4" />
            <span className="flex-1">{label}</span>
            {href === '/admin/dashboard' && (kpis?.pendingExtras ?? 0) > 0 && (
              <span className="rounded-full bg-amber-500 px-1.5 text-xs font-bold text-white">{kpis?.pendingExtras}</span>
            )}
          </Link>
        );
      })}
      <div className="mt-auto space-y-3 border-t pt-4">
        <Link href="/admin/whatsapp" className="flex items-center gap-2 px-3 text-xs text-muted-foreground">
          <span className={cn('h-2.5 w-2.5 rounded-full', waOk ? 'bg-green-500' : 'bg-red-500')} />
          WhatsApp {waOk ? 'verbonden' : 'niet verbonden'}
        </Link>
        <div className="px-3 text-sm font-medium">{me.user.name}</div>
        <button
          type="button"
          onClick={logout}
          className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <LogOut className="h-4 w-4" /> Uitloggen
        </button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r bg-card lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-[900] lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="relative h-full w-72 bg-card shadow-xl">
            <button type="button" className="absolute right-3 top-3 p-1" onClick={() => setOpen(false)} aria-label="Sluiten">
              <X className="h-5 w-5" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}
      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-card/90 px-4 backdrop-blur lg:hidden">
        <button type="button" onClick={() => setOpen(true)} aria-label="Menu">
          <Menu className="h-6 w-6" />
        </button>
        <span className="font-bold">ARKO</span>
        <span className={cn('ml-auto h-2.5 w-2.5 rounded-full', waOk ? 'bg-green-500' : 'bg-red-500')} />
      </header>
      <main className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">{children}</main>
    </div>
  );
}
