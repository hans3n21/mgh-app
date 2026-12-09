'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { PackOrderSummary } from '@/lib/shop/types';
import { readPicked } from './packState';

export default function PackenListeClient() {
  const [orders, setOrders] = useState<PackOrderSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<Record<number, number>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch('/api/shop/orders', { cache: 'no-store' });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Shop nicht erreichbar');
      setOrders(data.orders);
      const counts: Record<number, number> = {};
      for (const o of data.orders as PackOrderSummary[]) counts[o.id] = Object.values(readPicked(o.id)).filter(Boolean).length;
      setPicked(counts);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="pb-24">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <h1 className="text-xs font-bold uppercase tracking-wide text-slate-400">Bezahlt, noch nicht verschickt</h1>
        <button type="button" onClick={load} disabled={loading} className="min-h-9 rounded px-2 text-sm text-sky-400 disabled:text-slate-500">
          {loading ? 'Lädt …' : 'Aktualisieren'}
        </button>
      </div>

      {error && (
        <p className="rounded-xl border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">Shop nicht erreichbar: {error}</p>
      )}
      {!orders && !error && <p className="p-4 text-sm text-slate-400">Bestellungen werden geladen …</p>}
      {orders && orders.length === 0 && <p className="p-6 text-center text-sm text-slate-400">Nichts zu packen.</p>}

      <ul className="flex flex-col gap-2">
        {orders?.map((o) => {
          const date = new Date(o.createdAt);
          return (
            <li key={o.id}>
              <Link
                href={`/app/lager/packen/${o.id}`}
                className="flex flex-col gap-1.5 rounded-xl border border-slate-800 bg-slate-900 p-3 active:bg-slate-800"
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-base font-semibold text-slate-100">{o.name || 'Ohne Namen'}</span>
                  <span className="shrink-0 text-xs text-slate-400">#{o.number}</span>
                </span>
                <span className="truncate text-sm text-slate-400">
                  {o.city}
                  {o.country && o.country !== 'DE' ? ` (${o.country})` : ''} · {o.itemCount} {o.itemCount === 1 ? 'Teil' : 'Teile'}
                  {o.shippingMethod ? ` · ${o.shippingMethod}` : ''}
                </span>
                <span className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate text-slate-500">
                    {date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}
                    {o.route.length > 0 && ` · ${o.route.join(' → ')}`}
                  </span>
                  {picked[o.id] > 0 ? (
                    <span className="shrink-0 rounded-full bg-amber-300 px-2 py-0.5 font-semibold text-amber-950">angefangen</span>
                  ) : (
                    <span className="shrink-0 font-semibold text-sky-400">Packen ›</span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
