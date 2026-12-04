'use client';

import { useState } from 'react';
import { Check, Clock, Pencil, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import type { WorkLogWithNames } from '@/lib/types';
import { euro, extraLabel, formatDate, formatTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/misc';

type Decision = { decision: 'APPROVE' | 'MODIFY' | 'REJECT'; amount?: 0.5 | 1 };

export function PendingExtras({ items, onChanged }: { items: WorkLogWithNames[]; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);

  async function decide(log: WorkLogWithNames, body: Decision) {
    setBusy(`${log.id}:${body.decision}`);
    try {
      await api.post(`/admin/worklogs/${log.id}/extra`, body);
      const verb =
        body.decision === 'REJECT' ? 'afgewezen' : `goedgekeurd als ${extraLabel(body.amount ?? log.extraRequested)}`;
      toast.success(`Extra van ${log.workerName} ${verb}`);
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  if (items.length === 0) {
    return <EmptyState icon={<Check className="h-6 w-6" />} title="Geen openstaande Extra-aanvragen" />;
  }

  return (
    <ul className="divide-y">
      {items.map((log) => {
        const other: 0.5 | 1 = log.extraRequested === 1 ? 0.5 : 1;
        const extraCost = log.extraRequested * log.snapshotDailyRate;
        return (
          <li key={log.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="font-medium">
                {log.workerName} <span className="font-bold text-amber-600">{extraLabel(log.extraRequested)}</span>
              </div>
              <div className="truncate text-sm text-muted-foreground">
                {log.address}
                {log.city ? `, ${log.city}` : ''} · {formatDate(log.date, { weekday: true })}
              </div>
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="h-3 w-3" /> aangevraagd {formatTime(log.extraRequestedAt)} · ≈ {euro(extraCost)}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="success"
                loading={busy === `${log.id}:APPROVE`}
                disabled={busy !== null}
                onClick={() => decide(log, { decision: 'APPROVE' })}
              >
                <Check /> Goedkeuren {extraLabel(log.extraRequested)}
              </Button>
              <Button
                size="sm"
                variant="outline"
                loading={busy === `${log.id}:MODIFY`}
                disabled={busy !== null}
                onClick={() => decide(log, { decision: 'MODIFY', amount: other })}
              >
                <Pencil /> Aanpassen → {extraLabel(other)}
              </Button>
              <Button
                size="sm"
                variant="destructive"
                loading={busy === `${log.id}:REJECT`}
                disabled={busy !== null}
                onClick={() => decide(log, { decision: 'REJECT' })}
              >
                <X /> Afwijzen
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
