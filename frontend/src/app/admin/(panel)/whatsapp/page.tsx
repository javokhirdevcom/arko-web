'use client';

import { useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import { CheckCircle2, LogOut, RefreshCw, Settings, Smartphone, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage, fetcher } from '@/lib/api';
import type { SettingsResponse, WaSnapshot } from '@/lib/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader, Spinner } from '@/components/ui/misc';

const STATUS: Record<WaSnapshot['status'], string> = {
  CONNECTED: 'Ulangan ✅',
  CONNECTING: 'Ulanmoqda…',
  QR: 'QR kodni skanerlang',
  DISCONNECTED: 'Ulanmagan',
  LOGGED_OUT: 'Chiqib ketgan — yangi QR tayyorlanmoqda',
  DISABLED: "O'chirilgan (WA_ENABLED=false)",
};

/** WhatsApp bot pairing: shows the live QR code from the backend and refreshes it automatically. */
export default function WhatsAppPage() {
  const { data: wa, mutate } = useSWR<WaSnapshot>('/admin/whatsapp/status', fetcher, {
    // QR codes rotate every ~20 s, so poll quickly until connected.
    refreshInterval: (d) => (d?.status === 'CONNECTED' ? 15_000 : 2_000),
  });
  const { data: settings } = useSWR<SettingsResponse>('/admin/settings', fetcher);
  const [busy, setBusy] = useState<string | null>(null);
  const connected = wa?.status === 'CONNECTED';
  const s = settings?.settings;

  async function action(key: 'restart' | 'logout', path: string, msg: string) {
    setBusy(key);
    try {
      await api.post(path);
      toast.success(msg);
      void mutate();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader title="WhatsApp ulash" description="Bot raqamini QR kod orqali ulang. Sessiya MongoDB'da saqlanadi — server qayta ishga tushsa ham uzilmaydi." />

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="flex items-center gap-3">
              Holat:
              {connected ? (
                <Badge variant="success" className="text-sm">
                  <CheckCircle2 className="h-4 w-4" /> {STATUS.CONNECTED}
                </Badge>
              ) : (
                <Badge variant={wa?.status === 'QR' ? 'warning' : 'destructive'} className="text-sm">
                  <XCircle className="h-4 w-4" /> {wa ? STATUS[wa.status] : '…'}
                </Badge>
              )}
            </CardTitle>
            {wa?.me && (
              <CardDescription>
                Ulangan raqam: <b>+{wa.me.jid.split(/[:@]/)[0]}</b>
                {wa.me.name ? ` (${wa.me.name})` : ''}
              </CardDescription>
            )}
          </CardHeader>
          <CardContent className="space-y-5">
            {connected ? (
              <div className="flex flex-col items-center gap-3 rounded-xl bg-green-50 p-8 text-center text-green-900">
                <CheckCircle2 className="h-16 w-16 text-green-600" />
                <p className="text-lg font-semibold">WhatsApp ulandi!</p>
                <p className="text-sm">Endi guruhni tanlang va menejer raqamini kiriting.</p>
                <Link href="/admin/settings">
                  <Button tabIndex={-1}>
                    <Settings /> Guruh va menejer raqamini sozlash
                  </Button>
                </Link>
              </div>
            ) : wa?.status === 'QR' && wa.qrDataUrl ? (
              <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed bg-white p-6">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={wa.qrDataUrl} alt="WhatsApp QR" className="h-72 w-72 sm:h-80 sm:w-80" />
                <p className="text-center text-xs text-muted-foreground">QR kod har ~20 soniyada avtomatik yangilanadi.</p>
              </div>
            ) : wa?.status === 'DISABLED' ? (
              <p className="rounded-lg bg-muted p-6 text-center text-sm text-muted-foreground">
                WhatsApp serverda o&apos;chirilgan. Railway&apos;da <b>WA_ENABLED=true</b> qilib backend&apos;ni qayta ishga tushiring.
              </p>
            ) : (
              <div className="flex flex-col items-center gap-3 p-10 text-muted-foreground">
                <Spinner className="h-8 w-8" />
                <span>QR kod tayyorlanmoqda…</span>
                {wa?.lastError && <span className="text-xs">Oxirgi xato: {wa.lastError}</span>}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" loading={busy === 'restart'} onClick={() => action('restart', '/admin/whatsapp/restart', 'Qayta ulanmoqda')}>
                <RefreshCw /> Qayta ulash
              </Button>
              <Button
                variant="outline"
                loading={busy === 'logout'}
                onClick={() => {
                  if (window.confirm("WhatsApp'ni uzib, yangi QR kod chiqarilsinmi? (boshqa raqam ulash uchun)")) {
                    void action('logout', '/admin/whatsapp/logout', 'Uzildi — yangi QR kodni skanerlang');
                  }
                }}
              >
                <LogOut /> Uzish / boshqa raqam ulash
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Smartphone className="h-5 w-5" /> Qanday ulanadi
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="list-decimal space-y-3 pl-5 text-sm">
              <li>Bot uchun alohida telefon raqam tayyorlang (shaxsiy raqam emas). WhatsApp o&apos;rnatilgan bo&apos;lsin.</li>
              <li>Shu raqamni ish guruhiga qo&apos;shing (menejer reja yozadigan guruh).</li>
              <li>
                Bot telefonida WhatsApp → <b>Sozlamalar</b> (yoki ⋮) → <b>Bog&apos;langan qurilmalar</b> → <b>Qurilma ulash</b>.
              </li>
              <li>Chap tomondagi QR kodni skanerlang. Bir necha soniyada &quot;Ulangan ✅&quot; chiqadi.</li>
              <li>
                <Link href="/admin/settings" className="text-primary underline">
                  Instellingen
                </Link>{' '}
                sahifasida guruhni tanlang va menejer WhatsApp raqamini saqlang.
              </li>
              <li>Tekshirish: guruhga &quot;Ism Familiya / Ko&apos;cha 4 / Shahar&quot; yozing — xarita va menejerga tasdiq keladi.</li>
            </ol>
            <div className="mt-5 rounded-lg bg-muted p-3 text-xs text-muted-foreground">
              <p>
                Joriy guruh: <b>{s?.targetGroupName ?? 'tanlanmagan'}</b>
              </p>
              <p>
                Menejer raqami: <b>{s?.managerPhone ? `+${s.managerPhone}` : 'kiritilmagan'}</b>
              </p>
              <p>
                AI (OpenAI): <b>{settings ? (settings.system.openaiConfigured ? 'sozlangan' : 'OPENAI_API_KEY yo‘q') : '…'}</b>
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
