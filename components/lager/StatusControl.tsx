'use client';

import { useState } from 'react';
import { ORDER_STATUS_LABEL, type PackOrder } from '@/lib/shop/types';
import StatusBadge from './StatusBadge';

// Muss zu SETTABLE_STATUSES in lib/shop/orders.ts passen (dort Server-Code).
const OPTIONS: { status: string; hint: string }[] = [
  { status: 'processing', hint: 'Bezahlt bzw. freigegeben, kann gepackt werden.' },
  { status: 'on-hold', hint: 'Wartet, z. B. auf Zahlung oder ein Teil.' },
];

interface Props {
  order: PackOrder;
  onSaved: (order: PackOrder) => void;
}

/** Status-Schild der Packliste; antippen, um den Status im Shop zu aendern. */
export default function StatusControl({ order, onSaved }: Props) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const changeable = ['processing', 'on-hold', 'pending'].includes(order.status);

  const save = async (status: string) => {
    setSaving(status);
    setError(null);
    try {
      const r = await fetch(`/api/shop/orders/${order.id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Status nicht geändert');
      setOpen(false);
      onSaved(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(null);
    }
  };

  if (!changeable) return <StatusBadge status={order.status} />;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Status ${ORDER_STATUS_LABEL[order.status] || order.status} ändern`}
        className="inline-flex items-center gap-1 rounded-full"
      >
        <StatusBadge status={order.status} />
        <span className="text-[11px] text-slate-500" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <span className="order-last mt-1 flex w-full flex-col gap-2 rounded-xl border border-slate-700 bg-slate-950 p-2">
          <span className="px-1 text-xs text-slate-400">Status im Shop ändern:</span>
          {OPTIONS.filter((o) => o.status !== order.status).map((o) => (
            <button
              key={o.status}
              type="button"
              onClick={() => save(o.status)}
              disabled={saving !== null}
              className="flex min-h-12 flex-col items-start justify-center rounded-lg border border-slate-700 bg-slate-800 px-3 text-left disabled:opacity-50"
            >
              <span className="text-sm font-semibold text-slate-100">
                {saving === o.status ? 'Wird gesetzt …' : `→ ${ORDER_STATUS_LABEL[o.status]}`}
              </span>
              <span className="text-[11px] text-slate-400">{o.hint}</span>
            </button>
          ))}
          <span className="px-1 text-[11px] leading-snug text-slate-500">
            Der Shop vermerkt den Wechsel an der Bestellung und schickt dem Kunden die dafür eingestellte Mail (z. B. „Bestellung in Bearbeitung“).
          </span>
          {error && <span className="px-1 text-sm text-red-300">{error}</span>}
          <button type="button" onClick={() => setOpen(false)} className="min-h-10 text-sm text-slate-400">
            Abbrechen
          </button>
        </span>
      )}
    </>
  );
}
