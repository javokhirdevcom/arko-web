'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import useSWR from 'swr';
import { CalendarDays, Car, CheckCircle2, Clock, LogOut, MapPin, Navigation, Plus, Users, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { ApiError, api, errorMessage, fetcher } from '@/lib/api';
import { dictionaries } from '@/lib/i18n';
import type { Language, WorkLog, WorkerToday } from '@/lib/types';
import { cn, euro, formatDate, formatTime, mapsUrl } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Switch } from '@/components/ui/form';
import { Spinner } from '@/components/ui/misc';
import { InstallAppButton } from '@/components/install-app';

function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('UNSUPPORTED'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 });
  });
}

const LANGS: Array<{ code: Language; label: string }> = [
  { code: 'nl', label: 'NL' },
  { code: 'tr', label: 'TR' },
  { code: 'uz', label: 'UZ' },
];

export default function WorkerPage() {
  const router = useRouter();
  const { data, error, mutate } = useSWR<WorkerToday>('/worker/today', fetcher, { refreshInterval: 30_000 });
  const { data: history } = useSWR<{ items: Array<{ date: string; address: string; totalEarned: number; extraApproved: number; hasCarToday: boolean }> }>(
    data ? '/worker/history' : null,
    fetcher,
  );
  const [lang, setLang] = useState<Language>('nl');
  const [hasCar, setHasCar] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [extraBusy, setExtraBusy] = useState<number | null>(null);
  const t = dictionaries[lang];

  useEffect(() => {
    if (data) setLang(data.worker.language);
  }, [data?.worker.language]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (data?.today.log) setHasCar(data.today.log.hasCarToday);
  }, [data?.today.log?.id, data?.today.log?.hasCarToday]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) router.replace('/login');
    // The manager opened the home page (e.g. from the installed icon): send them to the admin panel.
    if (error instanceof ApiError && error.status === 403) router.replace('/admin/dashboard');
  }, [error, router]);

  async function changeLang(code: Language) {
    setLang(code);
    await api.patch('/auth/me/language', { language: code }).catch(() => undefined);
  }

  async function toggleCar(v: boolean) {
    setHasCar(v);
    try {
      await api.patch('/worker/today/car', { hasCarToday: v });
      void mutate();
    } catch (err) {
      setHasCar(!v);
      toast.error(errorMessage(err));
    }
  }

  async function checkIn() {
    setCheckingIn(true);
    try {
      let pos: GeolocationPosition;
      try {
        pos = await getPosition();
      } catch (err) {
        const code = (err as GeolocationPositionError).code;
        toast.error(code === 1 ? t.geoDenied : code === 2 ? t.geoUnavailable : code === 3 ? t.geoTimeout : t.geoUnsupported);
        return;
      }
      await api.post<{ log: WorkLog; distanceM: number }>('/worker/today/checkin', {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
        hasCarToday: hasCar,
      });
      if ('vibrate' in navigator) navigator.vibrate(120);
      toast.success(t.checkInOk);
      void mutate();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'OUTSIDE_GEOFENCE') {
        const d = err.details as { distanceM: number; radiusM: number } | undefined;
        toast.error(t.outsideFence.replace('{d}', String(d?.distanceM ?? '?')).replace('{r}', String(d?.radiusM ?? 200)), { duration: 8000 });
      } else {
        toast.error(errorMessage(err));
      }
    } finally {
      setCheckingIn(false);
    }
  }

  async function requestExtra(amount: 0.5 | 1) {
    setExtraBusy(amount);
    try {
      await api.post('/worker/today/extra', { amount });
      toast.success(t.extraSent);
      void mutate();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setExtraBusy(null);
    }
  }

  async function logout() {
    await api.post('/auth/logout').catch(() => undefined);
    router.replace('/login');
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        {error && !(error instanceof ApiError && (error.status === 401 || error.status === 403)) ? (
          <div className="p-6 text-center">
            <p className="mb-3">{errorMessage(error)}</p>
            <Button onClick={() => mutate()}>↻</Button>
          </div>
        ) : (
          <Spinner className="h-8 w-8" />
        )}
      </div>
    );
  }

  const { today, tomorrow, worker } = data;
  const log = today.log;
  const site = today.site;
  const checkedIn = log?.status === 'CHECKED_IN';

  const extraStatusView = (l: WorkLog) => {
    switch (l.extraStatus) {
      case 'PENDING':
        return { icon: <Clock className="h-5 w-5" />, text: `${t.extraPending} (+${l.extraRequested})`, cls: 'bg-amber-100 text-amber-900' };
      case 'APPROVED':
        return { icon: <CheckCircle2 className="h-5 w-5" />, text: `${t.extraApproved} (+${l.extraApproved})`, cls: 'bg-green-100 text-green-900' };
      case 'MODIFIED':
        return { icon: <CheckCircle2 className="h-5 w-5" />, text: `${t.extraModified} (+${l.extraApproved})`, cls: 'bg-green-100 text-green-900' };
      case 'REJECTED':
        return { icon: <XCircle className="h-5 w-5" />, text: t.extraRejected, cls: 'bg-red-100 text-red-900' };
      default:
        return null;
    }
  };
  const extraView = log ? extraStatusView(log) : null;
  const canRequestExtra = checkedIn && (log?.extraStatus === 'NONE' || log?.extraStatus === 'PENDING');

  return (
    <div className="mx-auto min-h-screen max-w-md bg-slate-50 pb-10">
      <header className="flex items-center justify-between bg-primary px-4 pb-6 pt-5 text-primary-foreground">
        <div>
          <div className="text-sm opacity-80">{formatDate(today.date, { weekday: true })}</div>
          <div className="text-xl font-bold">
            {t.hello}, {worker.name.split(' ')[0]} 👋
          </div>
        </div>
        <div className="flex items-center gap-1">
          {LANGS.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => changeLang(l.code)}
              className={cn('rounded px-2 py-1 text-xs font-bold', lang === l.code ? 'bg-white text-primary' : 'bg-white/15')}
            >
              {l.label}
            </button>
          ))}
          <button type="button" onClick={logout} className="ml-1 rounded p-1.5 hover:bg-white/15" aria-label={t.logout}>
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </header>

      <div className="-mt-3 space-y-4 px-4">
        {!log || !site ? (
          <Card>
            <CardContent className="p-6 text-center">
              <CalendarDays className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
              <p className="font-semibold">{t.noWorkToday}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t.noWorkHint}</p>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card className="overflow-hidden">
              <CardContent className="p-5">
                <div className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{t.yourAddress}</div>
                <div className="flex items-start gap-3">
                  <MapPin className="mt-1 h-6 w-6 shrink-0 text-primary" />
                  <div>
                    <div className="text-xl font-bold leading-tight">{site.address}</div>
                    <div className="text-muted-foreground">{site.city}</div>
                  </div>
                </div>
                {today.teammates.length > 0 && (
                  <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
                    <Users className="h-4 w-4" /> {t.teammates}: {today.teammates.join(', ')}
                  </div>
                )}
                <a href={mapsUrl(site)} target="_blank" rel="noreferrer" className="mt-4 block">
                  <Button variant="outline" size="lg" className="w-full" tabIndex={-1}>
                    <Navigation /> {t.openMaps}
                  </Button>
                </a>
              </CardContent>
            </Card>

            {log.status === 'ABSENT' ? (
              <Card>
                <CardContent className="p-5 text-center text-red-700">{t.absent}</CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="space-y-4 p-5">
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="car" className="flex items-center gap-2 font-medium">
                      <Car className="h-5 w-5 text-primary" /> {t.withCar} (+{euro(worker.carBonusAmount)})
                    </label>
                    <Switch id="car" checked={hasCar} disabled={checkedIn} onCheckedChange={toggleCar} aria-label={t.withCar} />
                  </div>

                  {checkedIn ? (
                    <div className="rounded-xl bg-green-600 p-5 text-center text-white">
                      <CheckCircle2 className="mx-auto mb-2 h-12 w-12" />
                      <div className="text-lg font-bold">
                        {t.checkedIn} {formatTime(log.checkInTime)}
                      </div>
                      <div className="text-sm opacity-90">
                        {log.manualCheckIn ? t.manualCheckIn : `${t.gpsVerified}${log.checkInDistanceM !== null ? ` · ${log.checkInDistanceM} m` : ''}`}
                      </div>
                    </div>
                  ) : (
                    <Button size="xl" variant="success" className="h-20 w-full text-lg" loading={checkingIn} onClick={checkIn}>
                      {checkingIn ? t.locating : (<><MapPin /> {t.checkIn}</>)}
                    </Button>
                  )}
                </CardContent>
              </Card>
            )}

            {log.status !== 'ABSENT' && (
              <Card>
                <CardContent className="space-y-3 p-5">
                  <div>
                    <div className="font-semibold">{t.extraTitle}</div>
                    <div className="text-sm text-muted-foreground">{checkedIn ? t.extraHint : t.extraAfterCheckIn}</div>
                  </div>
                  {extraView && (
                    <div className={cn('flex items-center gap-2 rounded-lg p-3 font-medium', extraView.cls)}>
                      {extraView.icon} {extraView.text}
                    </div>
                  )}
                  {canRequestExtra && (
                    <div className="grid grid-cols-2 gap-3">
                      {([0.5, 1] as const).map((amount) => (
                        <Button
                          key={amount}
                          size="lg"
                          variant={log.extraStatus === 'PENDING' && log.extraRequested === amount ? 'warning' : 'outline'}
                          loading={extraBusy === amount}
                          disabled={extraBusy !== null || (log.extraStatus === 'PENDING' && log.extraRequested === amount)}
                          onClick={() => requestExtra(amount)}
                        >
                          <Plus /> {amount === 0.5 ? t.extraHalf : t.extraFull}
                        </Button>
                      ))}
                    </div>
                  )}
                  {checkedIn && (
                    <div className="flex items-center justify-between border-t pt-3 text-sm">
                      <span className="text-muted-foreground">{t.earnedToday}</span>
                      <span className="text-lg font-bold">{euro(log.totalEarned)}</span>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </>
        )}

        <Card>
          <CardContent className="p-5">
            <div className="mb-1 text-xs font-semibold uppercase text-muted-foreground">
              {t.tomorrow} · {formatDate(tomorrow.date, { weekday: true })}
            </div>
            {tomorrow.site ? (
              <div>
                <div className="font-semibold">
                  {t.tomorrowAt}: {tomorrow.site.address}, {tomorrow.site.city}
                </div>
                {tomorrow.teammates.length > 0 && (
                  <div className="text-sm text-muted-foreground">
                    {t.teammates}: {tomorrow.teammates.join(', ')}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-muted-foreground">{t.tomorrowNone}</div>
            )}
          </CardContent>
        </Card>

        {(history?.items.length ?? 0) > 0 && (
          <Card>
            <CardContent className="p-5">
              <div className="mb-2 text-xs font-semibold uppercase text-muted-foreground">{t.history}</div>
              <ul className="divide-y text-sm">
                {history?.items.slice(0, 10).map((h) => (
                  <li key={h.date} className="flex items-center justify-between gap-2 py-2">
                    <span className="min-w-0">
                      <span className="block font-medium">{formatDate(h.date, { weekday: true })}</span>
                      <span className="block truncate text-xs text-muted-foreground">{h.address}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {h.hasCarToday && <Car className="h-4 w-4 text-muted-foreground" />}
                      {h.extraApproved > 0 && <span className="text-xs text-green-700">+{h.extraApproved}</span>}
                      <span className="font-semibold">{euro(h.totalEarned)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        <InstallAppButton label={t.installButton} iosHint={t.installIos} />
      </div>
    </div>
  );
}
