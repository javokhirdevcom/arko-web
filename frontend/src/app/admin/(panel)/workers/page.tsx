'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { Car, CalendarX, MapPin, Pencil, Plus, Trash2, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage, fetcher } from '@/lib/api';
import type { Roster, Worker } from '@/lib/types';
import { addDays, euro, formatDate, formatPhone, todayISO } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/form';
import { EmptyState, PageHeader, Spinner, Table, Td, Th } from '@/components/ui/misc';
import { WorkerFormDialog } from '@/components/worker-form-dialog';
import { AssignDialog } from '@/components/assign-dialog';

export default function WorkersPage() {
  const [rosterDate, setRosterDate] = useState(addDays(todayISO(), 1));
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<Worker | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [assignFor, setAssignFor] = useState<string | null>(null);

  const { data: workers, mutate: mutateWorkers } = useSWR<{ items: Worker[] }>(
    `/admin/workers${showInactive ? '?includeInactive=true' : ''}`,
    fetcher,
  );
  const { data: roster, mutate: mutateRoster } = useSWR<Roster>(`/admin/workers/roster?date=${rosterDate}`, fetcher, {
    refreshInterval: 30_000,
  });

  const refresh = () => {
    void mutateWorkers();
    void mutateRoster();
  };

  async function remove(w: Worker) {
    if (!window.confirm(`${w.name} verwijderen? Schilders met werkhistorie worden gedeactiveerd (loonhistorie blijft bewaard).`)) return;
    try {
      const res = await api.del<{ deactivated: boolean }>(`/admin/workers/${w.id}`);
      toast.success(res.deactivated ? `${w.name} gedeactiveerd` : `${w.name} verwijderd`);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  // Group scheduled painters by site for a compact matrix.
  const bySite = new Map<string, NonNullable<Roster['scheduled']>>();
  for (const s of roster?.scheduled ?? []) {
    const key = s.site ? `${s.site.address}|${s.site.city}` : '—';
    bySite.set(key, [...(bySite.get(key) ?? []), s]);
  }

  return (
    <>
      <PageHeader
        title="Schilders & rooster"
        description="Beheer schilders, dagtarieven en zie direct wie morgen geen werk heeft."
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <UserPlus /> Nieuwe schilder
          </Button>
        }
      />

      <Card className="mb-6">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle>Statusmatrix {formatDate(rosterDate, { weekday: true })}</CardTitle>
            <CardDescription>
              {roster ? `${roster.scheduled.length} ingepland · ${roster.unassigned.length} zonder werk` : 'Laden…'}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setRosterDate(todayISO())}>
              Vandaag
            </Button>
            <Button variant="outline" size="sm" onClick={() => setRosterDate(addDays(todayISO(), 1))}>
              Morgen
            </Button>
            <Input type="date" className="h-8 w-40" value={rosterDate} onChange={(e) => e.target.value && setRosterDate(e.target.value)} />
          </div>
        </CardHeader>
        <CardContent>
          {!roster ? (
            <Spinner />
          ) : (
            <div className="grid gap-6 lg:grid-cols-2">
              <div>
                <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-green-700">
                  <MapPin className="h-4 w-4" /> Ingepland ({roster.scheduled.length})
                </h4>
                {bySite.size === 0 ? (
                  <EmptyState title="Nog niemand ingepland" />
                ) : (
                  <div className="space-y-3">
                    {[...bySite.entries()].map(([key, list]) => (
                      <div key={key} className="rounded-lg border border-green-200 bg-green-50/50 p-3">
                        <div className="mb-2 text-sm font-medium">
                          {list[0].site?.address ?? 'Onbekend adres'}
                          <span className="text-muted-foreground">{list[0].site?.city ? `, ${list[0].site.city}` : ''}</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {list.map((s) => (
                            <Badge key={s.logId} variant={s.status === 'CHECKED_IN' ? 'success' : 'outline'} className="bg-card">
                              {s.worker.name}
                              {s.hasCarToday && <Car className="h-3 w-3" />}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-red-700">
                  <CalendarX className="h-4 w-4" /> Geen werk / vrij ({roster.unassigned.length})
                </h4>
                {roster.unassigned.length === 0 ? (
                  <EmptyState title="Iedereen heeft werk 🎉" />
                ) : (
                  <ul className="divide-y rounded-lg border border-red-200 bg-red-50/40">
                    {roster.unassigned.map((w) => (
                      <li key={w.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                        <span>
                          {w.name} {w.absent && <Badge variant="muted">afwezig</Badge>}
                        </span>
                        <Button size="sm" variant="outline" className="h-7" onClick={() => setAssignFor(w.id)}>
                          <Plus /> Inplannen
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle>Alle schilders ({workers?.items.length ?? 0})</CardTitle>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
            Toon inactieve
          </label>
        </CardHeader>
        <CardContent>
          {!workers ? (
            <Spinner />
          ) : workers.items.length === 0 ? (
            <EmptyState title="Nog geen schilders">Voeg je eerste schilder toe.</EmptyState>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Naam</Th>
                  <Th>Aliassen</Th>
                  <Th>Telefoon</Th>
                  <Th className="text-right">Dagtarief</Th>
                  <Th>Auto</Th>
                  <Th>Status</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {workers.items.map((w) => (
                  <tr key={w.id} className={w.isActive ? '' : 'opacity-50'}>
                    <Td className="font-medium">{w.name}</Td>
                    <Td className="max-w-[220px] truncate text-muted-foreground">{w.aliases.join(', ') || '—'}</Td>
                    <Td className="whitespace-nowrap">{formatPhone(w.phone)}</Td>
                    <Td className="text-right">{euro(w.dailyRate)}</Td>
                    <Td>{w.hasCar ? <Badge>+{euro(w.carBonusAmount)}</Badge> : <span className="text-muted-foreground">—</span>}</Td>
                    <Td>{w.isActive ? <Badge variant="success">Actief</Badge> : <Badge variant="muted">Inactief</Badge>}</Td>
                    <Td className="whitespace-nowrap text-right">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Bewerken"
                        onClick={() => {
                          setEditing(w);
                          setFormOpen(true);
                        }}
                      >
                        <Pencil />
                      </Button>
                      {w.isActive && (
                        <Button size="icon" variant="ghost" aria-label="Verwijderen" onClick={() => remove(w)}>
                          <Trash2 className="text-destructive" />
                        </Button>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>

      <WorkerFormDialog open={formOpen} onOpenChange={setFormOpen} worker={editing} onSaved={refresh} />
      <AssignDialog
        open={assignFor !== null}
        onOpenChange={(v) => !v && setAssignFor(null)}
        onDone={refresh}
        defaultWorkerId={assignFor ?? undefined}
        defaultDate={rosterDate}
      />
    </>
  );
}
