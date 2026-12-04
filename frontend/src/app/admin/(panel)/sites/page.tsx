'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { AlertTriangle, CheckCircle2, LocateFixed, Pencil, Plus, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage, fetcher } from '@/lib/api';
import type { SiteWithStats } from '@/lib/types';
import { euro, formatDate, mapsUrl } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/form';
import { EmptyState, PageHeader, Segmented, Spinner, Table, Td, Th } from '@/components/ui/misc';

type Filter = 'ACTIVE' | 'COMPLETED' | 'ALL';

export default function SitesPage() {
  const [filter, setFilter] = useState<Filter>('ACTIVE');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<SiteWithStats | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ address: '', city: '', lat: '', lng: '' });
  const [saving, setSaving] = useState(false);

  const key = `/admin/sites?status=${filter}${search ? `&search=${encodeURIComponent(search)}` : ''}`;
  const { data, mutate } = useSWR<{ items: SiteWithStats[] }>(key, fetcher);

  function openEdit(s: SiteWithStats | null) {
    setEditing(s);
    setCreating(!s);
    setForm({ address: s?.address ?? '', city: s?.city ?? '', lat: s?.lat?.toString() ?? '', lng: s?.lng?.toString() ?? '' });
  }

  async function save() {
    setSaving(true);
    try {
      if (creating) {
        await api.post('/admin/sites', { address: form.address, city: form.city });
        toast.success('Adres toegevoegd');
      } else if (editing) {
        const body: Record<string, unknown> = {};
        if (form.address !== editing.address) body.address = form.address;
        if (form.city !== editing.city) body.city = form.city;
        const lat = parseFloat(form.lat.replace(',', '.'));
        const lng = parseFloat(form.lng.replace(',', '.'));
        if (form.lat && form.lng && (lat !== editing.lat || lng !== editing.lng)) {
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error('Ongeldige coördinaten');
          body.lat = lat;
          body.lng = lng;
        }
        if (Object.keys(body).length) await api.patch(`/admin/sites/${editing.id}`, body);
        toast.success('Adres bijgewerkt');
      }
      setEditing(null);
      setCreating(false);
      void mutate();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function regeocode(s: SiteWithStats) {
    try {
      await api.post(`/admin/sites/${s.id}/geocode`);
      toast.success('Locatie gevonden');
      void mutate();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function toggleStatus(s: SiteWithStats) {
    try {
      await api.patch(`/admin/sites/${s.id}`, { status: s.status === 'ACTIVE' ? 'COMPLETED' : 'ACTIVE' });
      void mutate();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const dialogOpen = creating || editing !== null;

  return (
    <>
      <PageHeader
        title="Adressen / projecten"
        description="Adressen worden automatisch aangemaakt vanuit WhatsApp en op de kaart gezet."
        actions={
          <Button onClick={() => openEdit(null)}>
            <Plus /> Nieuw adres
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'ACTIVE', label: 'Actief' },
            { value: 'COMPLETED', label: 'Afgerond' },
            { value: 'ALL', label: 'Alles' },
          ]}
        />
        <Input className="max-w-xs" placeholder="Zoek adres…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <Card>
        <CardContent className="p-0">
          {!data ? (
            <div className="p-6">
              <Spinner />
            </div>
          ) : data.items.length === 0 ? (
            <div className="p-6">
              <EmptyState title="Geen adressen gevonden" />
            </div>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Adres</Th>
                  <Th>Locatie</Th>
                  <Th className="text-right">Mandagen</Th>
                  <Th className="text-right">Loonkosten</Th>
                  <Th>Laatst gewerkt</Th>
                  <Th>Status</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {data.items.map((s) => (
                  <tr key={s.id}>
                    <Td>
                      <a href={mapsUrl(s)} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                        {s.address}
                      </a>
                      <div className="text-xs text-muted-foreground">{s.city}</div>
                    </Td>
                    <Td>
                      {s.lat !== null ? (
                        <Badge variant="success">
                          <CheckCircle2 className="h-3 w-3" /> {s.geocodeStatus === 'MANUAL' ? 'handmatig' : 'gevonden'}
                        </Badge>
                      ) : (
                        <Badge variant="destructive">
                          <AlertTriangle className="h-3 w-3" /> niet gevonden
                        </Badge>
                      )}
                    </Td>
                    <Td className="text-right">{s.manDays}</Td>
                    <Td className="text-right">{euro(s.laborCost)}</Td>
                    <Td>{s.lastWorked ? formatDate(s.lastWorked) : '—'}</Td>
                    <Td>
                      <button type="button" onClick={() => toggleStatus(s)} title="Status wisselen">
                        {s.status === 'ACTIVE' ? <Badge>Actief</Badge> : <Badge variant="muted">Afgerond</Badge>}
                      </button>
                    </Td>
                    <Td className="whitespace-nowrap text-right">
                      <Button size="icon" variant="ghost" aria-label="Locatie opnieuw zoeken" onClick={() => regeocode(s)}>
                        <LocateFixed />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label="Bewerken" onClick={() => openEdit(s)}>
                        <Pencil />
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={dialogOpen}
        onOpenChange={(v) => {
          if (!v) {
            setEditing(null);
            setCreating(false);
          }
        }}
        title={creating ? 'Nieuw adres' : 'Adres bewerken'}
        description="Als de kaart het adres niet vindt, vul dan zelf de coördinaten in (rechtsklik in Google Maps → kopieer coördinaten)."
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setEditing(null);
                setCreating(false);
              }}
            >
              Annuleren
            </Button>
            <Button onClick={save} loading={saving}>
              Opslaan
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <div className="grid grid-cols-3 gap-3">
            <Field label="Straat + huisnummer" className="col-span-2">
              <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </Field>
            <Field label="Plaats">
              <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            </Field>
          </div>
          {!creating && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Breedtegraad (lat)">
                <Input value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} placeholder="52.4912" />
              </Field>
              <Field label="Lengtegraad (lng)">
                <Input value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} placeholder="4.7712" />
              </Field>
            </div>
          )}
          {!creating && editing?.geocodeDisplayName && (
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <RotateCcw className="mt-0.5 h-3 w-3" /> Gevonden als: {editing.geocodeDisplayName}
            </p>
          )}
        </div>
      </Dialog>
    </>
  );
}
