'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import type { SessionUser } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';
import { Spinner } from '@/components/ui/misc';

/** Manager login at /admin. Already logged-in managers go straight to the dashboard. */
export default function AdminLoginPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api
      .get<{ user: SessionUser }>('/auth/me')
      .then(({ user }) => {
        if (user.role === 'ADMIN') router.replace('/admin/dashboard');
        else setChecking(false);
      })
      .catch(() => setChecking(false));
  }, [router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post<{ user: SessionUser }>('/auth/admin/login', { phone, password });
      router.replace('/admin/dashboard');
    } catch (err) {
      toast.error(errorMessage(err));
      setLoading(false);
    }
  }

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-white">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <CardTitle className="text-xl">ARKO Admin</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid gap-4">
            <Field label="Telefon raqam">
              <Input type="tel" autoComplete="username" placeholder="06 12345678" value={phone} onChange={(e) => setPhone(e.target.value)} required />
            </Field>
            <Field label="Parol">
              <Input type="password" autoComplete="current-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
            </Field>
            <Button type="submit" size="lg" loading={loading} className="w-full">
              Kirish
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
