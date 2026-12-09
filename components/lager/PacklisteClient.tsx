'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { PackItem, PackOrder } from '@/lib/shop/types';
import { IGNORE_STATION_ID, setProductStation, type Laufweg, type StationItem } from '@/lib/shop/laufweg';
import AddressBlock from './AddressBlock';
import LabelPanel from './LabelPanel';
import StatusControl from './StatusControl';
import WaitingControl from './WaitingControl';
import { relativeDay } from '@/lib/shop/dates';
import StockStepper from './StockStepper';
import Thumb from './Thumb';
import { packCache } from './packCache';
import { readPicked, writePicked } from './packState';
import { saveStock } from './useShopData';

type SaveMark = 'saving' | 'saved' | 'error';

interface Props {
  orderId: number;
  /** In der rechten Spalte am Desktop: ohne Zurueck-Link, Fusszeile klebt an der Spalte. */
  embedded?: boolean;
  /** Bestellung hat sich im Shop geaendert (Label erstellt). */
  onChanged?: () => void;
}

export default function PacklisteClient({ orderId, embedded = false, onChanged }: Props) {
  const [order, setOrder] = useState<PackOrder | null>(() => packCache.orders.get(orderId) ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Record<number, boolean>>({});
  const [stock, setStock] = useState<Record<number, number>>({}); // lineId -> geaenderter Bestand
  const [marks, setMarks] = useState<Record<number, SaveMark>>({});
  const [stations, setStations] = useState<StationItem[]>([]);
  const [placing, setPlacing] = useState<number | null>(null);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const load = useCallback(
    async (fresh = false) => {
      setError(null);
      setLoading(true);
      try {
        const r = await fetch(`/api/shop/orders/${orderId}${fresh ? '?fresh=1' : ''}`, { cache: 'no-store' });
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || 'Bestellung nicht gefunden');
        packCache.orders.set(orderId, data);
        setOrder(data);
        setStock({});
        setMarks({});
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [orderId],
  );

  useEffect(() => {
    setPicked(readPicked(orderId));
    load();
    fetch('/api/shop/laufweg', { cache: 'no-store' })
      .then((r) => r.json())
      .then((lw: Laufweg) => setStations(lw.items.filter((i): i is StationItem => i.t === 's' && !i.ignore)))
      .catch(() => {});
  }, [orderId, load]);

  useEffect(() => {
    const map = timers.current;
    return () => map.forEach((t) => clearTimeout(t));
  }, []);

  const toggle = (lineId: number) => {
    setPicked((cur) => {
      const next = { ...cur, [lineId]: !cur[lineId] };
      writePicked(orderId, next);
      return next;
    });
  };

  // Bestand wird kurz nach der letzten Aenderung gespeichert: am Regal tippt man
  // oft mehrmals auf +/−, das soll nicht jedes Mal zum Shop gehen.
  const changeStock = (item: PackItem, value: number) => {
    if (!item.stockTarget) return;
    const target = item.stockTarget;
    setStock((s) => ({ ...s, [item.lineId]: value }));
    setMarks((m) => ({ ...m, [item.lineId]: 'saving' }));
    const old = timers.current.get(item.lineId);
    if (old) clearTimeout(old);
    timers.current.set(
      item.lineId,
      setTimeout(async () => {
        try {
          const [res] = await saveStock([{ id: target.id, parentId: target.parentId, stock: value }]);
          if (!res || res.error) throw new Error(res?.error);
          setMarks((m) => ({ ...m, [item.lineId]: 'saved' }));
        } catch {
          setMarks((m) => ({ ...m, [item.lineId]: 'error' }));
        }
      }, 800),
    );
  };

  const moveProduct = async (productId: number, stationId: string | null) => {
    setPlacing(null);
    // Frischen Stand holen und nur speichern, wenn niemand dazwischen gespeichert hat
    // (sonst mit dem neuen Stand noch einmal): die Sortierung anderer bleibt erhalten.
    let lw: Laufweg = await fetch('/api/shop/laufweg', { cache: 'no-store' }).then((r) => r.json());
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await fetch(`/api/shop/laufweg?base=${encodeURIComponent(lw.updatedAt ?? '')}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(setProductStation(lw, productId, stationId)),
      });
      if (r.status !== 409) break;
      lw = ((await r.json()) as { current: Laufweg }).current;
    }
    load(true);
  };

  if (error && !order) {
    return (
      <div className="flex flex-col gap-3">
        {!embedded && (
          <Link href="/app/lager" className="inline-flex min-h-11 w-fit items-center rounded-xl bg-slate-800 px-4 text-sm font-semibold text-slate-100">
            ‹ Übersicht
          </Link>
        )}
        <p className="rounded-xl border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">{error}</p>
      </div>
    );
  }
  if (!order) return <p className="p-4 text-sm text-slate-400">Packliste wird geladen …</p>;

  const total = order.items.length;
  const done = order.items.filter((i) => picked[i.lineId]).length;

  return (
    <div className={embedded ? 'pt-3' : 'pb-56'}>
      {!embedded && <BackBar name={order.shipping.name} number={order.number} />}
      <div className={`mb-3 bg-slate-900 px-4 pb-4 pt-2 ${embedded ? 'rounded-2xl' : '-mx-3 sm:mx-0 sm:rounded-2xl'}`}>
        <div className="flex min-h-10 items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => load(true)}
            disabled={loading}
            className="min-h-9 rounded px-1 text-xs text-slate-500 disabled:text-slate-600"
            title="Bestellung und Bestand neu aus dem Shop holen"
          >
            {loading
              ? 'lädt …'
              : `Stand ${new Date(order.loadedAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} · neu laden`}
          </button>
        </div>
        <AddressBlock
          order={order}
          onSaved={(fresh) => {
            packCache.orders.set(orderId, fresh);
            setOrder(fresh);
            onChanged?.();
          }}
        />
        <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <StatusControl
            order={order}
            onSaved={(fresh) => {
              packCache.orders.set(orderId, fresh);
              setOrder(fresh);
              onChanged?.();
            }}
          />
          <span>
            #{order.number} · bestellt <span className="font-semibold text-slate-300">{relativeDay(order.createdAt)}</span>
            {order.shippingMethod && ` · ${order.shippingMethod}`}
          </span>
        </p>
        <WaitingControl
          key={order.id}
          orderId={order.id}
          waiting={order.waiting ?? null}
          suggestions={order.items.filter((i) => !picked[i.lineId]).map((i) => i.name)}
          onSaved={(waiting) => {
            const next = { ...order, waiting };
            packCache.orders.set(orderId, next);
            setOrder(next);
            onChanged?.();
          }}
        />
        {order.customerNote && (
          <p className="mt-3 rounded-lg bg-amber-300 px-3 py-2 text-sm font-medium text-amber-950">
            Kundennotiz: {order.customerNote}
          </p>
        )}
        <div className="mt-3 flex items-center gap-3">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
            <div className="h-2 rounded-full bg-amber-300 transition-all" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
          </div>
          <span className="text-sm font-semibold text-slate-200">
            {done} von {total}
          </span>
        </div>
      </div>

      <ul className="flex flex-col gap-2">
        {order.items.map((item, i) => {
          const isPicked = !!picked[item.lineId];
          const header = i === 0 || order.items[i - 1].stationName !== item.stationName;
          const value = stock[item.lineId] ?? item.stock;
          const mark = marks[item.lineId];
          return (
            <li key={item.lineId}>
              {header && (
                <div className="px-1 pb-1 pt-3 text-xs font-bold uppercase tracking-wide text-amber-300">{item.stationName}</div>
              )}
              <div
                className={`rounded-xl border p-2.5 transition-colors ${
                  isPicked ? 'border-emerald-900 bg-emerald-950/40' : 'border-slate-800 bg-slate-900'
                }`}
              >
                <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => toggle(item.lineId)}
                  aria-pressed={isPicked}
                  aria-label={`${item.name} abhaken`}
                  className={`flex h-10 w-10 shrink-0 items-center justify-center`}
                >
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-lg border-2 ${
                      isPicked ? 'border-emerald-500 bg-emerald-600' : 'border-slate-500 bg-slate-950'
                    }`}
                    aria-hidden="true"
                  >
                    {isPicked && (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3">
                        <path d="M5 12l5 5 9-10" />
                      </svg>
                    )}
                  </span>
                </button>
                <Thumb src={item.image} size={52} zoom={{ title: item.name, subtitle: [item.sku, item.categoryName].filter(Boolean).join(' · ') }} />
                <button
                  type="button"
                  onClick={() => toggle(item.lineId)}
                  tabIndex={-1}
                  className="flex min-w-0 flex-1 items-center text-left"
                >
                  <span className={`flex min-w-0 flex-1 flex-col ${isPicked ? 'opacity-60' : ''}`}>
                    <span className={`text-[15px] font-semibold leading-snug text-slate-100 ${isPicked ? 'line-through' : ''}`}>
                      <span className={item.quantity > 1 ? 'mr-1 rounded bg-amber-300 px-1.5 text-amber-950' : 'mr-1'}>
                        {item.quantity}×
                      </span>
                      {item.name}
                    </span>
                    <span className="truncate text-xs text-slate-400">
                      {item.sku || 'ohne Art.-Nr.'}
                      {item.categoryName && ` · ${item.categoryName}`}
                    </span>
                    <span
                      className={`mt-0.5 w-fit rounded px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                        item.stationId && item.stationId !== IGNORE_STATION_ID ? 'bg-amber-300/15 text-amber-300' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      Ort: {item.stationName}
                    </span>
                    {(item.details || [])
                      .filter((d) => !d.highlight)
                      .map((d, i) => (
                        <span key={i} className="text-xs text-slate-300">
                          {d.label}: <span className="font-semibold">{d.value}</span>
                        </span>
                      ))}
                  </span>
                </button>
                </div>
                {(item.details || []).some((d) => d.highlight) && (
                  <div className="mt-2 rounded-lg bg-amber-300 px-3 py-2 text-sm text-amber-950">
                    {item.details
                      .filter((d) => d.highlight)
                      .map((d, i) => (
                        <div key={i}>
                          <span className="font-semibold">{d.label}:</span> {d.value}
                        </div>
                      ))}
                  </div>
                )}

                {item.stockTarget && (
                  <div className="mt-2 flex items-center gap-2 border-t border-slate-800 pt-2">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-xs text-slate-400">{item.reduced ? 'Bestand nach Entnahme' : 'Bestand'}</span>
                      <span className="text-[11px] text-slate-500">
                        {mark === 'saving' ? 'speichert …' : mark === 'saved' ? 'im Shop gespeichert' : mark === 'error' ? 'nicht gespeichert!' : ''}
                        {!mark && item.stock === null && 'im Shop bisher ohne Bestand'}
                      </span>
                    </span>
                    <StockStepper label={item.name} value={value} changed={stock[item.lineId] !== undefined} onChange={(n) => changeStock(item, n)} />
                  </div>
                )}

                <div className="mt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setPlacing(placing === item.lineId ? null : item.lineId)}
                    className="min-h-8 px-1 text-xs text-slate-500"
                  >
                    Liegt woanders?
                  </button>
                </div>
                {placing === item.lineId && (
                  <div className="flex flex-wrap gap-2 pb-1">
                    {stations.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => moveProduct(item.productId, s.id)}
                        className={`min-h-10 rounded-lg px-3 text-sm ${
                          item.stationId === s.id ? 'bg-sky-600 text-white' : 'border border-slate-700 bg-slate-800 text-slate-200'
                        }`}
                      >
                        {s.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => moveProduct(item.productId, null)}
                      className="min-h-10 rounded-lg border border-slate-700 bg-slate-800 px-3 text-sm text-slate-200"
                    >
                      wie Kategorie
                    </button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {order.payment && <PaymentSummary payment={order.payment} />}

      {done > 0 && (
        <button
          type="button"
          onClick={() => {
            setPicked({});
            writePicked(orderId, {});
          }}
          className="mt-3 min-h-10 w-full text-sm text-slate-500"
        >
          Häkchen zurücksetzen
        </button>
      )}

      <div className={embedded ? 'sticky bottom-0 z-10 -mx-3 mt-3 bg-slate-950 px-3 pb-3 pt-2' : 'fixed inset-x-0 bottom-[84px] z-40 px-3 lg:bottom-4'}>
        <div className={`mx-auto max-w-2xl rounded-2xl border border-slate-700 bg-slate-900 p-2 ${embedded ? '' : 'shadow-xl'}`}>
          <LabelPanel
            key={order.id}
            orderId={order.id}
            orderStatus={order.status}
            openCount={total - done}
            adminUrl={order.adminUrl}
            onCreated={() => {
              load(true);
              onChanged?.();
            }}
          />
        </div>
      </div>
    </div>
  );
}

function money(value: number, currency: string) {
  return value.toLocaleString('de-DE', { style: 'currency', currency: currency || 'EUR' });
}

/** Bestellsumme unten in der Packliste: was der Kunde bezahlt hat (oder noch zahlen muss). */
function PaymentSummary({ payment }: { payment: PackOrder['payment'] }) {
  const paid = !!payment.paidAt;
  return (
    <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900 px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-slate-400">{paid ? 'Bezahlt' : 'Bestellsumme'}</span>
        <span className="text-2xl font-bold tabular-nums text-slate-50">{money(payment.total, payment.currency)}</span>
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-400">
        <span>
          {payment.shipping > 0 ? `inkl. ${money(payment.shipping, payment.currency)} Versand` : 'ohne Versandkosten'}
          {payment.method && ` · ${payment.method}`}
        </span>
        {paid ? (
          <span className="font-semibold text-emerald-300">
            bezahlt am {new Date(payment.paidAt!).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}
          </span>
        ) : (
          <span className="rounded-full bg-amber-300 px-2 py-0.5 font-semibold text-amber-950">noch nicht bezahlt</span>
        )}
      </div>
    </div>
  );
}

/**
 * Zurueck zur Uebersicht: oben in der Packliste und, sobald das aus dem Bild
 * gescrollt ist, als feste Leiste am oberen Rand. (sticky geht hier nicht: der
 * App-Rahmen hat overflow-x-hidden.)
 */
function BackBar({ name, number }: { name: string; number: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setPinned(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const content = (
    <>
      <Link
        href="/app/lager"
        className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl bg-slate-800 px-4 text-sm font-semibold text-slate-100 active:bg-slate-700"
      >
        <span aria-hidden="true" className="text-lg leading-none">
          ‹
        </span>{' '}
        Übersicht
      </Link>
      <span className="min-w-0 truncate text-sm text-slate-400">
        <span className="font-semibold text-slate-200">{name || 'Ohne Namen'}</span> · #{number}
      </span>
    </>
  );
  return (
    <>
      <div ref={ref} className="mb-2 flex items-center gap-3">
        {content}
      </div>
      {pinned && (
        <div className="fixed inset-x-0 top-0 z-50 border-b border-slate-800 bg-slate-950/95 px-3 py-2 backdrop-blur">
          <div className="mx-auto flex max-w-2xl items-center gap-3">{content}</div>
        </div>
      )}
    </>
  );
}
