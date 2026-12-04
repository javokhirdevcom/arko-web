'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import type { SessionUser } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';
import { InstallAppButton } from '@/components/install-app';

/** Painter login: phone + PIN. The session then stays until "Uitloggen". */
export default function WorkerLoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);

  // Already logged in (e.g. opened from the home-screen icon) → straight to the app.
  useEffect(() => {
    api
      .get<{ user: SessionUser }>('/auth/me')
      .then(({ user }) => router.replace(user.role === 'ADMIN' ? '/admin/dashboard' : '/'))
      .catch(() => undefined);
  }, [router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post<{ user: SessionUser }>('/auth/login', { phone, pin });
      router.replace('/');
    } catch (err) {
      toast.error(errorMessage(err));
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-blue-50 to-slate-100 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/icon-192.png" alt="ARKO" className="mb-2 h-16 w-16 rounded-2xl" />
          <CardTitle className="text-xl">ARKO Schilders</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid gap-4">
            <Field label="Telefoon / Telefon / Telefon raqam">
              <Input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="06 12345678"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </Field>
            <Field label="PIN">
              <Input
                type="password"
                inputMode="numeric"
                pattern="\d{4,6}"
                maxLength={6}
                autoComplete="current-password"
                placeholder="••••"
                className="text-center text-2xl tracking-[0.5em]"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                required
              />
            </Field>
            <Button type="submit" size="lg" loading={loading} className="w-full">
              Inloggen / Giriş / Kirish
            </Button>
          </form>
          <div className="mt-6">
            <InstallAppButton
              label="Installeren / Yükle / O'rnatish"
              iosHint="iPhone: Deel-knop ⬆️ → 'Zet op beginscherm' / Paylaş → 'Ana Ekrana Ekle' / Ulashish → 'Bosh ekranga qo'shish'"
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
