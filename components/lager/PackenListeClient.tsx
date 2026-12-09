'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ORDER_STATUS_LABEL, type PackOrderSummary } from '@/lib/shop/types';
import StatusBadge from './StatusBadge';
import { packCache } from './packCache';
import { readPicked } from './packState';

interface Props {
  /** Auf dem Desktop: gewaehlte Bestellung (wird hervorgehoben). */
  selectedId?: number | null;
  /** Auf dem Desktop: Bestellung rechts zeigen statt die Seite zu wechseln. */
  onSelect?: (id: number) => void;
  onLoaded?: (orders: PackOrderSummary[]) => void;
  /** Erhoehen, um die Liste neu zu laden (z. B. nach einem Label). */
  refreshKey?: number;
}

function pickedCounts(orders: PackOrderSummary[]) {
  const counts: Record<number, number> = {};
  for (const o of orders) counts[o.id] = Object.values(readPicked(o.id)).filter(Boolean).length;
  return counts;
}

export default function PackenListeClient({ selectedId, onSelect, onLoaded, refreshKey = 0 }: Props) {
  const [orders, setOrders] = useState<PackOrderSummary[] | null>(packCache.list);
  const [loadedAt, setLoadedAt] = useState(packCache.listAt);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<Record<number, number>>({});
  const onLoadedRef = useRef(onLoaded);
  useEffect(() => {
    onLoadedRef.current = onLoaded;
  });

  // Der Server antwortet sofort aus seinem Speicher. Ist dessen Stand aelter
  // als 30 s, wird still im Hintergrund beim Shop nachgefragt.
  const load = useCallback(async (fresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch(`/api/shop/orders${fresh ? '?fresh=1' : ''}`, { cache: 'no-store' });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Shop nicht erreichbar');
      packCache.list = data.orders;
      packCache.listAt = data.loadedAt;
      setOrders(data.orders);
      setLoadedAt(data.loadedAt);
      onLoadedRef.current?.(data.orders);
      if (!fresh && Date.now() - data.loadedAt > 30_000) {
        await load(true);
        return;
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (packCache.list) onLoadedRef.current?.(packCache.list);
    load();
  }, [load, refreshKey]);

  // Haekchen liegen auf dem Geraet; neu zaehlen, wenn sich Liste oder Auswahl aendert
  useEffect(() => {
    if (orders) setPicked(pickedCounts(orders));
  }, [orders, selectedId]);

  return (
    <div className="pb-24 lg:pb-4">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <h1 className="text-xs font-bold uppercase tracking-wide text-slate-400">Offene Bestellungen</h1>
        <button type="button" onClick={() => load(true)} disabled={loading} className="min-h-9 rounded px-2 text-sm text-sky-400 disabled:text-slate-500">
          {loading
            ? orders
              ? 'prüft auf Neues …'
              : 'Lädt …'
            : loadedAt
              ? `Stand ${new Date(loadedAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} · neu laden`
              : 'Neu laden'}
        </button>
      </div>

      {error && <p className="mb-2 rounded-xl border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">Shop nicht erreichbar: {error}</p>}
      {!orders && !error && <p className="p-4 text-sm text-slate-400">Bestellungen werden geladen …</p>}
      {orders && orders.length === 0 && <p className="p-6 text-center text-sm text-slate-400">Nichts zu packen.</p>}

      <ul className="flex flex-col gap-2">
        {orders?.map((o, i) => {
          const date = new Date(o.createdAt);
          const header = i === 0 || orders[i - 1].status !== o.status;
          const count = header ? orders.filter((x) => x.status === o.status).length : 0;
          const selected = selectedId === o.id;
          return (
            <li key={o.id}>
              {header && (
                <div className="px-1 pb-1 pt-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                  {ORDER_STATUS_LABEL[o.status] || o.status} · {count}
                </div>
              )}
              <Link
                href={`/app/lager/packen/${o.id}`}
                onClick={(e) => {
                  if (onSelect) {
                    e.preventDefault();
                    onSelect(o.id);
                  }
                }}
                aria-current={selected ? 'true' : undefined}
                className={`flex flex-col gap-1.5 rounded-xl border p-3 active:bg-slate-800 ${
                  selected ? 'border-sky-500 bg-slate-800' : 'border-slate-800 bg-slate-900 hover:border-slate-700'
                }`}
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
                  <span className="flex min-w-0 items-center gap-2">
                    <StatusBadge status={o.status} />
                    <span className="truncate text-slate-500">
                      {date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}
                      {o.route.length > 0 && ` · ${o.route.join(' → ')}`}
                    </span>
                  </span>
                  {picked[o.id] > 0 ? (
                    <span className="shrink-0 rounded-full bg-amber-300 px-2 py-0.5 font-semibold text-amber-950">angefangen</span>
                  ) : (
                    !onSelect && <span className="shrink-0 font-semibold text-sky-400">Packen ›</span>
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
