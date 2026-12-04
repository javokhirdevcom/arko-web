'use client';

import { useEffect, useState } from 'react';
import useSWR from 'swr';
import Link from 'next/link';
import { Bot, CheckCircle2, MessageCircle, QrCode, RefreshCw, Send, Smartphone, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage, fetcher } from '@/lib/api';
import type { ParseLogItem, SettingsResponse, WaSnapshot } from '@/lib/types';
import { formatDate } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/form';
import { PageHeader, Spinner } from '@/components/ui/misc';

const STATUS_LABEL: Record<WaSnapshot['status'], string> = {
  CONNECTED: 'Verbonden',
  CONNECTING: 'Verbinden…',
  QR: 'Scan QR-code',
  DISCONNECTED: 'Niet verbonden',
  LOGGED_OUT: 'Uitgelogd',
  DISABLED: 'Uitgeschakeld',
};

const PARSE_BADGE: Record<ParseLogItem['status'], 'success' | 'warning' | 'destructive' | 'muted' | 'default'> = {
  APPLIED: 'success',
  PARTIAL: 'warning',
  ERROR: 'destructive',
  IGNORED: 'muted',
  DRY_RUN: 'default',
  PROCESSING: 'default',
};

export default function SettingsPage() {
  const { data: wa, mutate: mutateWa } = useSWR<WaSnapshot>('/admin/whatsapp/status', fetcher, {
    refreshInterval: (d) => (d?.status === 'CONNECTED' ? 15_000 : 3_000),
  });
  const connected = wa?.status === 'CONNECTED';
  const { data: groups, mutate: mutateGroups, isValidating: groupsLoading } = useSWR<{
    items: Array<{ jid: string; subject: string; size: number }>;
  }>(connected ? '/admin/whatsapp/groups' : null, fetcher);
  const { data: settings, mutate: mutateSettings } = useSWR<SettingsResponse>('/admin/settings', fetcher);
  const { data: logs, mutate: mutateLogs } = useSWR<{ items: ParseLogItem[] }>('/admin/parser/logs?limit=25', fetcher, {
    refreshInterval: 30_000,
  });

  const [managerPhone, setManagerPhone] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [testText, setTestText] = useState('Burak Mehmet\nPopulierenkade 4\nWormerveer');
  const [testResult, setTestResult] = useState<{ log: ParseLogItem; workerNames: Record<string, string> } | null>(null);

  useEffect(() => {
    if (settings) setManagerPhone(settings.settings.managerPhone ? `+${settings.settings.managerPhone}` : '');
  }, [settings]);

  async function run<T>(key: string, fn: () => Promise<T>, success?: string) {
    setBusy(key);
    try {
      const r = await fn();
      if (success) toast.success(success);
      return r;
    } catch (err) {
      toast.error(errorMessage(err));
      return undefined;
    } finally {
      setBusy(null);
    }
  }

  async function saveSettings(patch: Partial<SettingsResponse['settings']>, msg = 'Opgeslagen') {
    await run('settings', () => api.put('/admin/settings', patch), msg);
    void mutateSettings();
  }

  async function parse(apply: boolean) {
    const res = await run(apply ? 'apply' : 'parse-test', () =>
      api.post<{ log: ParseLogItem; workerNames: Record<string, string> }>('/admin/parser/run', { text: testText, apply }),
    );
    if (res) {
      setTestResult(res);
      void mutateLogs();
      if (apply && res.log.status !== 'ERROR') toast.success(`Planning verwerkt (${res.log.appliedCount} schilders)`);
    }
  }

  const s = settings?.settings;
  const selectedGroupMissing = Boolean(s?.targetGroupJid && groups && !groups.items.some((g) => g.jid === s.targetGroupJid));

  return (
    <>
      <PageHeader title="Instellingen & AI" description="Planningsgroep, manager-nummer, meldingen en de AI-parser." />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MessageCircle className="h-5 w-5" /> WhatsApp-verbinding
            </CardTitle>
            <CardDescription>QR-code scannen en opnieuw verbinden gaat via de pagina &quot;WhatsApp ulash&quot;.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3">
              {connected ? (
                <Badge variant="success" className="text-sm">
                  <CheckCircle2 className="h-4 w-4" /> {STATUS_LABEL.CONNECTED}
                </Badge>
              ) : (
                <Badge variant={wa?.status === 'QR' ? 'warning' : 'destructive'} className="text-sm">
                  <XCircle className="h-4 w-4" /> {wa ? STATUS_LABEL[wa.status] : '…'}
                </Badge>
              )}
              {wa?.me && <span className="text-sm text-muted-foreground">+{wa.me.jid.split(/[:@]/)[0]}</span>}
            </div>
            <Link href="/admin/whatsapp">
              <Button variant="outline" tabIndex={-1}>
                <QrCode /> WhatsApp ulash (QR-code)
              </Button>
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Smartphone className="h-5 w-5" /> Groep & manager
            </CardTitle>
            <CardDescription>De AI leest alleen berichten uit de gekozen groep.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <Field label="Planningsgroep (WhatsApp)" hint={s?.targetGroupName ? `Huidig: ${s.targetGroupName}` : 'Nog geen groep gekozen'}>
              <div className="flex gap-2">
                <Select
                  disabled={!connected || !groups}
                  value={s?.targetGroupJid ?? ''}
                  onChange={(e) => {
                    const g = groups?.items.find((x) => x.jid === e.target.value);
                    void saveSettings({ targetGroupJid: g?.jid ?? null, targetGroupName: g?.subject ?? null }, 'Groep opgeslagen');
                  }}
                >
                  <option value="">{connected ? '— kies groep —' : 'Verbind eerst WhatsApp'}</option>
                  {selectedGroupMissing && s?.targetGroupJid && <option value={s.targetGroupJid}>{s.targetGroupName ?? s.targetGroupJid}</option>}
                  {groups?.items.map((g) => (
                    <option key={g.jid} value={g.jid}>
                      {g.subject} ({g.size})
                    </option>
                  ))}
                </Select>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-10 w-10 shrink-0"
                  aria-label="Groepen vernieuwen"
                  disabled={!connected}
                  onClick={() => mutateGroups(api.get('/admin/whatsapp/groups?refresh=true'))}
                >
                  <RefreshCw className={groupsLoading ? 'animate-spin' : ''} />
                </Button>
              </div>
            </Field>

            <Field label="WhatsApp-nummer manager" hint="Ontvangt Extra-meldingen, planningsbevestigingen en PDF-rapporten.">
              <div className="flex gap-2">
                <Input type="tel" value={managerPhone} onChange={(e) => setManagerPhone(e.target.value)} placeholder="+31 6 12345678" />
                <Button loading={busy === 'settings'} onClick={() => saveSettings({ managerPhone: managerPhone || null })}>
                  Opslaan
                </Button>
              </div>
            </Field>

            <div className="space-y-3">
              {(
                [
                  ['extraAlertsEnabled', 'Extra-aanvragen melden via WhatsApp'],
                  ['sendParseConfirmations', 'Bevestiging sturen na verwerken planning'],
                  ['weeklyReportEnabled', 'Weekrapport (PDF) elke zondagavond'],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="flex items-center justify-between rounded-md border p-3">
                  <span className="text-sm">{label}</span>
                  <Switch checked={Boolean(s?.[key])} disabled={!s} onCheckedChange={(v) => saveSettings({ [key]: v })} aria-label={label} />
                </div>
              ))}
            </div>
            {s?.lastWeeklyReportAt && (
              <p className="text-xs text-muted-foreground">Laatste weekrapport: {new Date(s.lastWeeklyReportAt).toLocaleString('nl-NL')}</p>
            )}
            <Button
              variant="outline"
              loading={busy === 'test'}
              disabled={!connected || !s?.managerPhone}
              onClick={() => run('test', () => api.post('/admin/whatsapp/test'), 'Testbericht verstuurd')}
            >
              <Send /> Testbericht naar manager
            </Button>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bot className="h-5 w-5" /> AI-planningsparser
            </CardTitle>
            <CardDescription>
              {settings
                ? settings.system.openaiConfigured
                  ? `Model ${settings.system.openaiModel} · geocoder ${settings.system.geocoder} · geofence ${settings.system.geofenceRadiusM} m`
                  : 'OPENAI_API_KEY ontbreekt op de server — de parser staat uit.'
                : ''}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-3">
              <Textarea rows={7} value={testText} onChange={(e) => setTestText(e.target.value)} />
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" loading={busy === 'parse-test'} onClick={() => parse(false)}>
                  Test (niets opslaan)
                </Button>
                <Button loading={busy === 'apply'} onClick={() => parse(true)}>
                  Verwerk als planning
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Handig als WhatsApp even niet werkt: plak het bericht van de manager en verwerk het hier.
              </p>
              {testResult && (
                <div className="rounded-lg border bg-muted/40 p-3 text-sm">
                  <div className="mb-2 flex items-center gap-2">
                    <Badge variant={PARSE_BADGE[testResult.log.status]}>{testResult.log.status}</Badge>
                    {testResult.log.result && <span>Datum: {formatDate(testResult.log.result.date, { weekday: true })}</span>}
                  </div>
                  {testResult.log.error && <p className="text-destructive">{testResult.log.error}</p>}
                  {testResult.log.result && !testResult.log.result.isAssignment && <p>Geen planning herkend (gewoon bericht).</p>}
                  <ul className="space-y-1">
                    {testResult.log.result?.assignments.map((a) => (
                      <li key={`${a.address}-${a.city}`}>
                        📍 <b>{a.address}</b>
                        {a.city ? `, ${a.city}` : ''}: {a.workerIds.map((id) => testResult.workerNames[id] ?? id).join(', ')}
                      </li>
                    ))}
                  </ul>
                  {(testResult.log.result?.unmatchedNames.length ?? 0) > 0 && (
                    <p className="mt-2 text-amber-700">Onbekende namen: {testResult.log.result?.unmatchedNames.join(', ')}</p>
                  )}
                </div>
              )}
            </div>
            <div>
              <h4 className="mb-2 text-sm font-semibold">Laatste verwerkte berichten</h4>
              <ul className="max-h-[360px] space-y-2 overflow-y-auto">
                {logs?.items.length === 0 && <li className="text-sm text-muted-foreground">Nog geen berichten verwerkt.</li>}
                {logs?.items.map((l) => (
                  <li key={l._id} className="rounded-md border p-2 text-xs">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <Badge variant={PARSE_BADGE[l.status]}>{l.status}</Badge>
                      <span className="text-muted-foreground">
                        {new Date(l.createdAt).toLocaleString('nl-NL')} · {l.source === 'WHATSAPP' ? 'WhatsApp' : 'handmatig'}
                      </span>
                      {l.appliedCount > 0 && <span>{l.appliedCount} ingepland</span>}
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-muted-foreground">{l.text.slice(0, 240)}</pre>
                    {l.unmatchedNames.length > 0 && <p className="text-amber-700">Onbekend: {l.unmatchedNames.join(', ')}</p>}
                    {l.error && <p className="text-destructive">{l.error}</p>}
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
