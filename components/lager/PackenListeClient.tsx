'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ORDER_STATUS_LABEL, type PackOrderSummary } from '@/lib/shop/types';
import { daysAgo, relativeDay } from '@/lib/shop/dates';
import { isAbroad } from '@/lib/shop/country';
import CountryBadge from './CountryBadge';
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

const STATUS_ORDER = ['processing', 'on-hold', 'pending'];

type SortDir = 'oldest' | 'newest';
const SORT_KEY = 'lager:packen-sortierung';

/**
 * Nach Status gruppiert; innerhalb einer Gruppe stehen wartende Bestellungen
 * hinten, sonst nach Bestelldatum (aelteste oder neueste zuerst).
 */
function sortForPacking(orders: PackOrderSummary[], dir: SortDir) {
  const rank = (st: string) => (STATUS_ORDER.includes(st) ? STATUS_ORDER.indexOf(st) : STATUS_ORDER.length);
  const sign = dir === 'newest' ? -1 : 1;
  return [...orders].sort(
    (a, b) =>
      rank(a.status) - rank(b.status) ||
      Number(!!a.waiting) - Number(!!b.waiting) ||
      sign * (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
  );
}

/** Farbe des Bestelldatums: frisch gruen, nach einer Woche auffaellig. */
function agePill(days: number) {
  if (days <= 0) return 'bg-emerald-900/60 text-emerald-200';
  if (days === 1) return 'bg-sky-900/60 text-sky-200';
  if (days <= 7) return 'bg-slate-800 text-slate-200';
  return 'bg-amber-900/60 text-amber-200';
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
  const [sortDir, setSortDir] = useState<SortDir>('oldest');
  const sortRef = useRef<SortDir>('oldest');
  useEffect(() => {
    const saved = localStorage.getItem(SORT_KEY);
    if (saved === 'newest' || saved === 'oldest') {
      sortRef.current = saved;
      setSortDir(saved);
    }
  }, []);
  const changeSort = (dir: SortDir) => {
    sortRef.current = dir;
    setSortDir(dir);
    localStorage.setItem(SORT_KEY, dir);
  };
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
      onLoadedRef.current?.(sortForPacking(data.orders, sortRef.current));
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

  const shown = orders ? sortForPacking(orders, sortDir) : null;

  return (
    <div className="pb-24 lg:pb-4">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <h1 className="truncate text-xs font-bold uppercase tracking-wide text-slate-400">Offene Bestellungen</h1>
        <button type="button" onClick={() => load(true)} disabled={loading} className="min-h-9 shrink-0 whitespace-nowrap rounded px-2 text-sm text-sky-400 disabled:text-slate-500">
          {loading
            ? orders
              ? 'prüft auf Neues …'
              : 'Lädt …'
            : loadedAt
              ? `${new Date(loadedAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} · neu laden`
              : 'Neu laden'}
        </button>
      </div>

      <div role="group" aria-label="Sortierung" className="mb-2 grid grid-cols-2 gap-1 rounded-xl bg-slate-900 p-1 text-xs font-semibold">
        {(
          [
            ['oldest', 'Älteste zuerst'],
            ['newest', 'Neueste zuerst'],
          ] as const
        ).map(([dir, label]) => (
          <button
            key={dir}
            type="button"
            aria-pressed={sortDir === dir}
            onClick={() => changeSort(dir)}
            className={`min-h-9 rounded-lg ${sortDir === dir ? 'bg-slate-700 text-slate-50' : 'text-slate-400'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p className="mb-2 rounded-xl border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">Shop nicht erreichbar: {error}</p>}
      {!orders && !error && <p className="p-4 text-sm text-slate-400">Bestellungen werden geladen …</p>}
      {orders && orders.length === 0 && <p className="p-6 text-center text-sm text-slate-400">Nichts zu packen.</p>}

      <ul className="flex flex-col gap-2">
        {shown?.map((o, i) => {
          const header = i === 0 || shown[i - 1].status !== o.status;
          const count = header ? shown.filter((x) => x.status === o.status).length : 0;
          const selected = selectedId === o.id;
          const days = daysAgo(o.createdAt);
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
                className={`flex flex-col gap-1 rounded-xl border p-3 active:bg-slate-800 ${
                  selected ? 'border-sky-500 bg-slate-800' : 'border-slate-800 bg-slate-900 hover:border-slate-700'
                }`}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={`truncate text-base font-semibold ${o.waiting ? 'text-slate-300' : 'text-slate-50'}`}>
                      {o.name || 'Ohne Namen'}
                    </span>
                    {isAbroad(o.country) && <CountryBadge code={o.country} />}
                  </span>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 text-sm font-semibold ${agePill(days)}`}
                    title={`bestellt am ${new Date(o.createdAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}`}
                  >
                    {relativeDay(o.createdAt)}
                  </span>
                </span>
                <span className="truncate text-sm text-slate-400">
                  {o.city} · {o.itemCount} {o.itemCount === 1 ? 'Teil' : 'Teile'}
                  {o.shippingMethod ? ` · ${o.shippingMethod}` : ''}
                </span>
                {o.waiting && (
                  <span className="mt-0.5 rounded-lg bg-amber-300 px-2.5 py-1.5 text-sm text-amber-950">
                    <span className="font-semibold">Wartet auf:</span> {o.waiting.text}
                    <span className="text-amber-900"> · seit {relativeDay(o.waiting.since)}</span>
                  </span>
                )}
                <span className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate text-slate-500">
                    #{o.number}
                    {o.route.length > 0 && ` · ${o.route.join(', ')}`}
                  </span>
                  {picked[o.id] > 0 ? (
                    <span className="shrink-0 rounded-full bg-slate-700 px-2 py-0.5 font-semibold text-slate-100">angefangen</span>
                  ) : (
                    !onSelect && !o.waiting && <span className="shrink-0 font-semibold text-sky-400">Packen ›</span>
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
