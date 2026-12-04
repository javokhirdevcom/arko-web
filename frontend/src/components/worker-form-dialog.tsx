'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import type { Language, Worker } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Switch } from '@/components/ui/form';

export function WorkerFormDialog({
  open,
  onOpenChange,
  worker,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  worker: Worker | null;
  onSaved: () => void;
}) {
  const isEdit = Boolean(worker);
  const [name, setName] = useState('');
  const [aliases, setAliases] = useState('');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [dailyRate, setDailyRate] = useState('150');
  const [carBonus, setCarBonus] = useState('50');
  const [hasCar, setHasCar] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [language, setLanguage] = useState<Language>('nl');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(worker?.name ?? '');
    setAliases(worker?.aliases.join(', ') ?? '');
    setPhone(worker ? `+${worker.phone}` : '');
    setPin('');
    setDailyRate(String(worker?.dailyRate ?? 150));
    setCarBonus(String(worker?.carBonusAmount ?? 50));
    setHasCar(worker?.hasCar ?? false);
    setIsActive(worker?.isActive ?? true);
    setLanguage(worker?.language ?? 'nl');
  }, [open, worker]);

  async function save() {
    const rate = Number(dailyRate.replace(',', '.'));
    const bonus = Number(carBonus.replace(',', '.'));
    if (!name.trim()) return toast.error('Naam is verplicht');
    if (!Number.isFinite(rate) || rate < 0) return toast.error('Ongeldig dagtarief');
    if (!Number.isFinite(bonus) || bonus < 0) return toast.error('Ongeldige autobonus');
    if (!isEdit && !/^\d{4,6}$/.test(pin)) return toast.error('PIN moet 4 tot 6 cijfers zijn');
    if (isEdit && pin && !/^\d{4,6}$/.test(pin)) return toast.error('PIN moet 4 tot 6 cijfers zijn');

    const body = {
      name: name.trim(),
      aliases: aliases
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
      phone,
      dailyRate: rate,
      carBonusAmount: bonus,
      hasCar,
      language,
      ...(pin ? { pin } : {}),
      ...(isEdit ? { isActive } : {}),
    };
    setSaving(true);
    try {
      if (worker) await api.patch(`/admin/workers/${worker.id}`, body);
      else await api.post('/admin/workers', body);
      toast.success(isEdit ? 'Schilder bijgewerkt' : 'Schilder toegevoegd');
      onSaved();
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={isEdit ? `${worker?.name} bewerken` : 'Nieuwe schilder'}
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
        <Field label="Naam">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Burak Yılmaz" />
        </Field>
        <Field label="WhatsApp-aliassen" hint="Namen/bijnamen die de manager in de groep gebruikt, gescheiden door komma's. Bijv: Burak, Bürak, Bur">
          <Input value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="Burak, Bürak" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Telefoon (WhatsApp)">
            <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="06 12345678" />
          </Field>
          <Field label={isEdit ? 'Nieuwe PIN (leeg = ongewijzigd)' : 'PIN (4-6 cijfers)'}>
            <Input
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="1234"
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Dagtarief (€)">
            <Input inputMode="decimal" value={dailyRate} onChange={(e) => setDailyRate(e.target.value)} />
          </Field>
          <Field label="Autobonus (€)">
            <Input inputMode="decimal" value={carBonus} onChange={(e) => setCarBonus(e.target.value)} />
          </Field>
          <Field label="Taal app">
            <Select value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
              <option value="nl">Nederlands</option>
              <option value="tr">Türkçe</option>
              <option value="uz">O&apos;zbekcha</option>
            </Select>
          </Field>
        </div>
        <div className="flex items-center justify-between rounded-md border p-3">
          <span className="text-sm">
            Standaard met auto
            <span className="block text-xs text-muted-foreground">Vooringevuld bij check-in; per dag aan te passen</span>
          </span>
          <Switch checked={hasCar} onCheckedChange={setHasCar} aria-label="Standaard met auto" />
        </div>
        {isEdit && (
          <div className="flex items-center justify-between rounded-md border p-3">
            <span className="text-sm">Actief</span>
            <Switch checked={isActive} onCheckedChange={setIsActive} aria-label="Actief" />
          </div>
        )}
      </div>
    </Dialog>
  );
}
