'use client';

import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import { Building2, CalendarDays, Car, Download, Send, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage, fetcher } from '@/lib/api';
import type { DailySummary, SiteReport, SiteWithStats, Totals, Worker, WorkerReport } from '@/lib/types';
import { addDays, euro, extraLabel, formatDate, todayISO } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/form';
import { EmptyState, PageHeader, Segmented, Spinner, Table, Td, Th } from '@/components/ui/misc';

type Preset = '1w' | '1m' | '3m' | 'custom';
type View = 'worker' | 'site' | 'daily';

function presetRange(p: Exclude<Preset, 'custom'>): { from: string; to: string } {
  const to = todayISO();
  const days = p === '1w' ? 6 : p === '1m' ? 29 : 89;
  return { from: addDays(to, -days), to };
}

function TotalsBar({ totals, extra }: { totals: Totals; extra?: React.ReactNode }) {
  const items: Array<[string, string]> = [
    ['Gewerkte dagen', String(totals.days)],
    ['Basis', euro(totals.baseTotal)],
    ['Autobonus', `${euro(totals.carTotal)} (${totals.carDays}×)`],
    ['Extra', `${euro(totals.extraTotal)} (${totals.extraDays} d)`],
    ['Totaal', euro(totals.grandTotal)],
  ];
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
      {items.map(([label, value], i) => (
        <div key={label} className={`rounded-lg border p-3 ${i === items.length - 1 ? 'border-primary bg-primary/5' : ''}`}>
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="text-lg font-bold">{value}</div>
        </div>
      ))}
      {extra}
    </div>
  );
}

function rangeQuery(r: { from: string; to: string }) {
  return `from=${r.from}&to=${r.to}`;
}

export default function ReportsPage() {
  const [preset, setPreset] = useState<Preset>('1w');
  const [custom, setCustom] = useState({ from: addDays(todayISO(), -6), to: todayISO() });
  const [view, setView] = useState<View>('worker');
  const [workerId, setWorkerId] = useState('');
  const [siteId, setSiteId] = useState('');
  const [sending, setSending] = useState(false);

  const range = useMemo(() => (preset === 'custom' ? custom : presetRange(preset)), [preset, custom]);
  const validRange = range.from <= range.to;
  const q = rangeQuery(range);

  const { data: workers } = useSWR<{ items: Worker[] }>('/admin/workers?includeInactive=true', fetcher);
  const { data: sites } = useSWR<{ items: SiteWithStats[] }>('/admin/sites?status=ALL', fetcher);

  useEffect(() => {
    if (!workerId && workers?.items.length) setWorkerId(workers.items[0].id);
  }, [workers, workerId]);
  useEffect(() => {
    if (!siteId && sites?.items.length) setSiteId(sites.items[0].id);
  }, [sites, siteId]);

  const { data: workerReport, isLoading: wLoading } = useSWR<WorkerReport>(
    view === 'worker' && workerId && validRange ? `/admin/reports/worker/${workerId}?${q}` : null,
    fetcher,
  );
  const { data: siteReport, isLoading: sLoading } = useSWR<SiteReport>(
    view === 'site' && siteId && validRange ? `/admin/reports/site/${siteId}?${q}` : null,
    fetcher,
  );
  const { data: daily, isLoading: dLoading } = useSWR<DailySummary>(
    view === 'daily' && validRange ? `/admin/reports/daily?${q}` : null,
    fetcher,
  );

  async function sendWhatsApp(path: string) {
    setSending(true);
    try {
      await api.post(path, range);
      toast.success('PDF verstuurd naar de WhatsApp van de manager');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <PageHeader title="Rapporten & analyse" description="Loonoverzichten per schilder, per adres en per dag." />

      <Card className="mb-6">
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <Segmented
            value={preset}
            onChange={setPreset}
            options={[
              { value: '1w', label: '1 week' },
              { value: '1m', label: '1 maand' },
              { value: '3m', label: '3 maanden' },
              { value: 'custom', label: 'Aangepast' },
            ]}
          />
          {preset === 'custom' ? (
            <div className="flex items-center gap-2">
              <Input type="date" className="h-9 w-40" value={custom.from} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} />
              <span>–</span>
              <Input type="date" className="h-9 w-40" value={custom.to} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} />
            </div>
          ) : (
            <span className="text-sm text-muted-foreground">
              {formatDate(range.from)} – {formatDate(range.to)}
            </span>
          )}
          {!validRange && <span className="text-sm text-destructive">Begindatum ligt na einddatum</span>}
        </CardContent>
      </Card>

      <Segmented
        className="mb-4"
        value={view}
        onChange={setView}
        options={[
          { value: 'worker', label: <><Users className="h-4 w-4" /> Per schilder (Ishchilar bo&apos;yicha)</> },
          { value: 'site', label: <><Building2 className="h-4 w-4" /> Per adres (Adres bo&apos;yicha)</> },
          { value: 'daily', label: <><CalendarDays className="h-4 w-4" /> Per dag (Kunlik umumiy)</> },
        ]}
      />

      {view === 'worker' && (
        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
            <div className="w-full max-w-xs">
              <Select value={workerId} onChange={(e) => setWorkerId(e.target.value)}>
                {workers?.items.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                    {w.isActive ? '' : ' (inactief)'}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                className={!workerId || !validRange ? 'pointer-events-none opacity-50' : ''}
                href={`/api/admin/reports/worker/${workerId}/pdf?${q}`}
              >
                <Button variant="outline" tabIndex={-1}>
                  <Download /> Download PDF
                </Button>
              </a>
              <Button
                variant="success"
                loading={sending}
                disabled={!workerId || !validRange}
                onClick={() => sendWhatsApp(`/admin/reports/worker/${workerId}/whatsapp`)}
              >
                <Send /> PDF via WhatsApp naar manager
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {wLoading || !workerReport ? (
              workerId ? <Spinner /> : <EmptyState title="Nog geen schilders" />
            ) : (
              <>
                <TotalsBar totals={workerReport.totals} />
                {workerReport.pendingExtras > 0 && (
                  <p className="mb-3 text-sm text-amber-700">
                    {workerReport.pendingExtras} Extra-aanvraag(en) wachten nog op goedkeuring en tellen niet mee.
                  </p>
                )}
                {workerReport.rows.length === 0 ? (
                  <EmptyState title="Geen gewerkte dagen in deze periode" />
                ) : (
                  <Table>
                    <thead>
                      <tr>
                        <Th>Datum</Th>
                        <Th>Adres</Th>
                        <Th className="text-right">Dagtarief</Th>
                        <Th className="text-right">Autobonus</Th>
                        <Th className="text-center">Extra</Th>
                        <Th className="text-right">Dagtotaal</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {workerReport.rows.map((r) => (
                        <tr key={r.logId}>
                          <Td className="whitespace-nowrap">{formatDate(r.date, { weekday: true })}</Td>
                          <Td>
                            {r.address}
                            <span className="text-muted-foreground">{r.city ? `, ${r.city}` : ''}</span>
                            {!r.gpsVerified && <Badge variant="muted" className="ml-2">handmatig</Badge>}
                          </Td>
                          <Td className="text-right">{euro(r.baseRate)}</Td>
                          <Td className="text-right">{r.carBonus ? `+${euro(r.carBonus)}` : '—'}</Td>
                          <Td className="text-center">
                            {r.extra ? <Badge variant="success">{extraLabel(r.extra)}</Badge> : r.extraStatus === 'PENDING' ? <Badge variant="warning">⏳</Badge> : '—'}
                          </Td>
                          <Td className="text-right font-semibold">{euro(r.total)}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {view === 'site' && (
        <Card>
          <CardHeader>
            <div className="w-full max-w-md">
              <Select value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                {sites?.items.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.address}
                    {s.city ? `, ${s.city}` : ''}
                    {s.status === 'COMPLETED' ? ' (afgerond)' : ''}
                  </option>
                ))}
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {sLoading || !siteReport ? (
              siteId ? <Spinner /> : <EmptyState title="Nog geen adressen" />
            ) : (
              <>
                <TotalsBar totals={siteReport.totals} />
                <p className="mb-3 text-sm text-muted-foreground">
                  {siteReport.uniqueWorkers} verschillende schilders
                  {siteReport.firstDate && siteReport.lastDate
                    ? ` · ${formatDate(siteReport.firstDate)} – ${formatDate(siteReport.lastDate)}`
                    : ''}
                </p>
                {siteReport.rows.length === 0 ? (
                  <EmptyState title="Niemand heeft hier gewerkt in deze periode" />
                ) : (
                  <Table>
                    <thead>
                      <tr>
                        <Th>Datum</Th>
                        <Th>Schilder</Th>
                        <Th className="text-right">Dagtarief</Th>
                        <Th className="text-right">Autobonus</Th>
                        <Th className="text-center">Extra</Th>
                        <Th className="text-right">Kosten</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {siteReport.rows.map((r) => (
                        <tr key={r.logId}>
                          <Td className="whitespace-nowrap">{formatDate(r.date, { weekday: true })}</Td>
                          <Td className="font-medium">{r.workerName}</Td>
                          <Td className="text-right">{euro(r.baseRate)}</Td>
                          <Td className="text-right">{r.carBonus ? `+${euro(r.carBonus)}` : '—'}</Td>
                          <Td className="text-center">{r.extra ? <Badge variant="success">{extraLabel(r.extra)}</Badge> : '—'}</Td>
                          <Td className="text-right font-semibold">{euro(r.total)}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {view === 'daily' && (
        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
            <CardTitle>
              Totale loonkosten: <span className="text-primary">{euro(daily?.grandTotal ?? 0)}</span>
            </CardTitle>
            <div className="flex flex-wrap gap-2">
              <a className={!validRange ? 'pointer-events-none opacity-50' : ''} href={`/api/admin/reports/crew/pdf?${q}`}>
                <Button variant="outline" tabIndex={-1}>
                  <Download /> Ploegrapport PDF
                </Button>
              </a>
              <Button variant="success" loading={sending} disabled={!validRange} onClick={() => sendWhatsApp('/admin/reports/crew/whatsapp')}>
                <Send /> Via WhatsApp
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {dLoading || !daily ? (
              <Spinner />
            ) : daily.days.length === 0 ? (
              <EmptyState title="Geen gewerkte dagen in deze periode" />
            ) : (
              <div className="space-y-3">
                {daily.days.map((d) => (
                  <details key={d.date} className="group rounded-lg border">
                    <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 p-3">
                      <span className="font-medium">{formatDate(d.date, { weekday: true })}</span>
                      <span className="flex items-center gap-3 text-sm">
                        <Badge variant="outline">
                          <Users className="h-3 w-3" /> {d.workerCount}
                        </Badge>
                        <Badge variant="outline">
                          <Car className="h-3 w-3" /> {d.carCount}
                        </Badge>
                        <span className="font-bold">{euro(d.total)}</span>
                      </span>
                    </summary>
                    <div className="border-t px-3 pb-3">
                      <Table>
                        <tbody>
                          {d.workers.map((w) => (
                            <tr key={`${d.date}-${w.workerId}`}>
                              <Td className="font-medium">{w.name}</Td>
                              <Td className="text-muted-foreground">{w.address}</Td>
                              <Td>{w.hasCar ? <Car className="h-4 w-4" /> : null}</Td>
                              <Td>{w.extra ? <Badge variant="success">{extraLabel(w.extra)}</Badge> : null}</Td>
                              <Td className="text-right">{euro(w.total)}</Td>
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                    </div>
                  </details>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
