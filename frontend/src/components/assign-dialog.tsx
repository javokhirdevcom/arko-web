'use client';

import { useEffect, useState } from 'react';
import useSWR from 'swr';
import { toast } from 'sonner';
import { api, errorMessage, fetcher } from '@/lib/api';
import type { SiteWithStats, Worker } from '@/lib/types';
import { addDays, todayISO } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Switch } from '@/components/ui/form';
import { Segmented } from '@/components/ui/misc';

/**
 * Manual override: assign or move a painter to an address for a date,
 * optionally marking them checked-in (e.g. phone battery died).
 */
export function AssignDialog({
  open,
  onOpenChange,
  onDone,
  defaultWorkerId,
  defaultDate,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onDone: () => void;
  defaultWorkerId?: string;
  defaultDate?: string;
}) {
  const { data: workers } = useSWR<{ items: Worker[] }>(open ? '/admin/workers' : null, fetcher);
  const { data: sites } = useSWR<{ items: SiteWithStats[] }>(open ? '/admin/sites?status=ACTIVE' : null, fetcher);

  const [workerId, setWorkerId] = useState('');
  const [date, setDate] = useState(todayISO());
  const [siteMode, setSiteMode] = useState<'existing' | 'new'>('existing');
  const [siteId, setSiteId] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [hasCar, setHasCar] = useState(false);
  const [markCheckedIn, setMarkCheckedIn] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setWorkerId(defaultWorkerId ?? '');
    setDate(defaultDate ?? todayISO());
    setSiteId('');
    setAddress('');
    setCity('');
    setMarkCheckedIn(false);
  }, [open, defaultWorkerId, defaultDate]);

  useEffect(() => {
    const w = workers?.items.find((x) => x.id === workerId);
    if (w) setHasCar(w.hasCar);
  }, [workerId, workers]);

  useEffect(() => {
    if (sites && sites.items.length === 0) setSiteMode('new');
  }, [sites]);

  async function save() {
    if (!workerId) return toast.error('Kies een schilder');
    if (siteMode === 'existing' && !siteId) return toast.error('Kies een adres');
    if (siteMode === 'new' && address.trim().length < 3) return toast.error('Vul een adres in');
    setSaving(true);
    try {
      const res = await api.post<{ action: string }>('/admin/worklogs', {
        workerId,
        date,
        ...(siteMode === 'existing' ? { siteId } : { address, city }),
        hasCarToday: hasCar,
        markCheckedIn: markCheckedIn && date === todayISO(),
      });
      toast.success(
        res.action === 'moved' ? 'Schilder verplaatst' : res.action === 'created' ? 'Schilder ingepland' : 'Planning bijgewerkt',
      );
      onDone();
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const today = todayISO();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Schilder inplannen / verplaatsen"
      description="Handmatige planning. Een bestaande planning voor die dag wordt verplaatst."
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Annuleren
          </Button>
          <Button onClick={save} loading={saving}>
            Opslaan
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="Schilder">
          <Select value={workerId} onChange={(e) => setWorkerId(e.target.value)}>
            <option value="">— kies —</option>
            {workers?.items.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Datum">
          <div className="flex gap-2">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <Button variant="outline" size="sm" className="h-10" onClick={() => setDate(today)}>
              Vandaag
            </Button>
            <Button variant="outline" size="sm" className="h-10" onClick={() => setDate(addDays(today, 1))}>
              Morgen
            </Button>
          </div>
        </Field>
        <div className="grid gap-2">
          <Segmented
            value={siteMode}
            onChange={setSiteMode}
            options={[
              { value: 'existing', label: 'Bestaand adres' },
              { value: 'new', label: 'Nieuw adres' },
            ]}
          />
          {siteMode === 'existing' ? (
            <Select value={siteId} onChange={(e) => setSiteId(e.target.value)}>
              <option value="">— kies adres —</option>
              {sites?.items.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.address}
                  {s.city ? `, ${s.city}` : ''}
                </option>
              ))}
            </Select>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <Input className="col-span-2" placeholder="Populierenkade 4" value={address} onChange={(e) => setAddress(e.target.value)} />
              <Input placeholder="Wormerveer" value={city} onChange={(e) => setCity(e.target.value)} />
            </div>
          )}
        </div>
        <div className="flex items-center justify-between rounded-md border p-3">
          <span className="text-sm">Met auto (+autobonus)</span>
          <Switch checked={hasCar} onCheckedChange={setHasCar} aria-label="Met auto" />
        </div>
        {date === today && (
          <div className="flex items-center justify-between rounded-md border p-3">
            <span className="text-sm">
              Direct als ingecheckt markeren
              <span className="block text-xs text-muted-foreground">Bijv. telefoon leeg — zonder GPS-verificatie</span>
            </span>
            <Switch checked={markCheckedIn} onCheckedChange={setMarkCheckedIn} aria-label="Ingecheckt" />
          </div>
        )}
      </div>
    </Dialog>
  );
}
