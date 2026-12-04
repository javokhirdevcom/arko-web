'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import useSWR from 'swr';
import { AlertTriangle, Car, Clock, Euro, HardHat, MapPin, Plus, RotateCcw, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage, fetcher } from '@/lib/api';
import type { Kpis, MapSite, WorkLogWithNames } from '@/lib/types';
import { addDays, euro, extraLabel, formatDate, formatTime, todayISO } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, PageHeader, Segmented, Spinner } from '@/components/ui/misc';
import { PendingExtras } from '@/components/pending-extras';
import { AssignDialog } from '@/components/assign-dialog';

const SiteMap = dynamic(() => import('@/components/site-map'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center">
      <Spinner />
    </div>
  ),
});

function Kpi({ icon, label, value, sub, tone }: { icon: React.ReactNode; label: string; value: string; sub?: string; tone?: string }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4 p-5">
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${tone ?? 'bg-primary/10 text-primary'}`}>{icon}</div>
        <div className="min-w-0">
          <div className="text-xs font-medium uppercase text-muted-foreground">{label}</div>
          <div className="text-2xl font-bold">{value}</div>
          {sub && <div className="truncate text-xs text-muted-foreground">{sub}</div>}
        </div>
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const [day, setDay] = useState<'today' | 'tomorrow'>('today');
  const [assignOpen, setAssignOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const { data: kpis, mutate: mutateKpis } = useSWR<Kpis>('/admin/dashboard/kpis', fetcher, { refreshInterval: 10_000 });
  const { data: map, mutate: mutateMap } = useSWR<{ date: string; items: MapSite[] }>(`/admin/dashboard/map?day=${day}`, fetcher, {
    refreshInterval: 20_000,
  });
  const { data: pending, mutate: mutatePending } = useSWR<{ items: WorkLogWithNames[] }>('/admin/worklogs/extras/pending', fetcher, {
    refreshInterval: 10_000,
  });

  const refreshAll = () => {
    void mutateKpis();
    void mutateMap();
    void mutatePending();
  };

  async function manualCheckIn(logId: string, name: string) {
    setBusy(logId);
    try {
      await api.post(`/admin/worklogs/${logId}/checkin`);
      toast.success(`${name} handmatig ingecheckt`);
      refreshAll();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function undoCheckIn(logId: string, name: string) {
    setBusy(logId);
    try {
      await api.patch(`/admin/worklogs/${logId}`, { status: 'PLANNED' });
      toast.success(`Check-in van ${name} ongedaan gemaakt`);
      refreshAll();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const sites = map?.items ?? [];
  const unlocated = sites.filter((s) => s.site.lat === null || s.site.lng === null);
  const live = day === 'today';
  const date = live ? todayISO() : addDays(todayISO(), 1);

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`${formatDate(todayISO(), { weekday: true })} — live overzicht van alle schilders`}
        actions={
          <Button onClick={() => setAssignOpen(true)}>
            <Plus /> Inplannen / verplaatsen
          </Button>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          icon={<HardHat className="h-5 w-5" />}
          label="Actieve schilders vandaag"
          value={kpis ? `${kpis.activePaintersToday} / ${kpis.plannedToday}` : '—'}
          sub={kpis ? `${kpis.notCheckedIn} nog niet ingecheckt` : undefined}
          tone="bg-green-100 text-green-700"
        />
        <Kpi
          icon={<Car className="h-5 w-5" />}
          label="Auto's vandaag"
          value={kpis ? String(kpis.carsUsedToday) : '—'}
          sub="ingecheckt met auto"
        />
        <Kpi
          icon={<Clock className="h-5 w-5" />}
          label="Extra in afwachting"
          value={kpis ? String(kpis.pendingExtras) : '—'}
          sub="wacht op goedkeuring"
          tone={kpis?.pendingExtras ? 'bg-amber-100 text-amber-700' : undefined}
        />
        <Kpi
          icon={<Euro className="h-5 w-5" />}
          label="Loonkosten vandaag"
          value={kpis ? euro(kpis.totalWageCostToday) : '—'}
          sub={kpis ? `verwacht ${euro(kpis.projectedWageCostToday)}` : undefined}
        />
      </div>

      {(pending?.items.length ?? 0) > 0 && (
        <Card className="mb-6 border-amber-300">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-600" /> Extra-aanvragen
            </CardTitle>
            <CardDescription>Alleen goedgekeurde Extra telt mee in de loonberekening.</CardDescription>
          </CardHeader>
          <CardContent>
            <PendingExtras items={pending?.items ?? []} onChanged={refreshAll} />
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
            <div>
              <CardTitle>Kaart Nederland</CardTitle>
              <CardDescription>{formatDate(date, { weekday: true })}</CardDescription>
            </div>
            <Segmented
              value={day}
              onChange={setDay}
              options={[
                { value: 'today', label: 'Vandaag (live)' },
                { value: 'tomorrow', label: 'Morgen (gepland)' },
              ]}
            />
          </CardHeader>
          <CardContent>
            <div className="h-[460px] overflow-hidden rounded-lg border">
              <SiteMap sites={sites} live={live} />
            </div>
            <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
              {live ? (
                <>
                  <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-full bg-green-600" /> iedereen ingecheckt</span>
                  <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-full bg-amber-500" /> deels</span>
                  <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-full bg-red-600" /> nog niemand</span>
                </>
              ) : (
                <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-full bg-blue-600" /> gepland</span>
              )}
            </div>
            {unlocated.length > 0 && (
              <div className="mt-3 flex items-start gap-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Geen GPS-locatie voor: {unlocated.map((s) => s.site.address).join(', ')}. Corrigeer dit bij{' '}
                  <a href="/admin/sites" className="underline">Adressen</a>, anders kan niemand daar inchecken.
                </span>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>{live ? 'Vandaag per adres' : 'Morgen per adres'}</CardTitle>
            <CardDescription>{sites.length} adressen · {sites.reduce((s, x) => s + x.workers.length, 0)} schilders</CardDescription>
          </CardHeader>
          <CardContent className="max-h-[560px] space-y-4 overflow-y-auto">
            {!map && <Spinner />}
            {map && sites.length === 0 && (
              <EmptyState icon={<MapPin className="h-6 w-6" />} title="Nog geen planning">
                Plaats de planning in de WhatsApp-groep of plan handmatig in.
              </EmptyState>
            )}
            {sites.map((s) => (
              <div key={s.site.id} className="rounded-lg border p-3">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div>
                    <div className="font-medium">{s.site.address}</div>
                    <div className="text-xs text-muted-foreground">{s.site.city}</div>
                  </div>
                  <div className="text-right text-sm font-semibold">{euro(live ? s.actualCost : s.projectedCost)}</div>
                </div>
                <ul className="space-y-1.5">
                  {s.workers.map((w) => (
                    <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="flex items-center gap-1.5">
                        {w.workerName}
                        {w.hasCarToday && <Car className="h-3.5 w-3.5 text-muted-foreground" />}
                        {w.extraStatus === 'PENDING' && <Badge variant="warning">Extra {extraLabel(w.extraRequested)} ⏳</Badge>}
                        {(w.extraStatus === 'APPROVED' || w.extraStatus === 'MODIFIED') && (
                          <Badge variant="success">Extra {extraLabel(w.extraApproved)}</Badge>
                        )}
                      </span>
                      <span className="flex items-center gap-1.5">
                        {w.status === 'CHECKED_IN' ? (
                          <>
                            <Badge variant="success">
                              <UserCheck className="h-3 w-3" /> {formatTime(w.checkInTime)}
                              {w.manualCheckIn ? ' (hand)' : ''}
                            </Badge>
                            {live && (
                              <button
                                type="button"
                                title="Check-in ongedaan maken"
                                className="text-muted-foreground hover:text-foreground disabled:opacity-40"
                                disabled={busy === w.id}
                                onClick={() => undoCheckIn(w.id, w.workerName)}
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </>
                        ) : (
                          <>
                            <Badge variant="warning">Gepland</Badge>
                            {live && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-6 px-2 text-[11px]"
                                loading={busy === w.id}
                                onClick={() => manualCheckIn(w.id, w.workerName)}
                              >
                                Check-in
                              </Button>
                            )}
                          </>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <AssignDialog open={assignOpen} onOpenChange={setAssignOpen} onDone={refreshAll} defaultDate={date} />
    </>
  );
}
