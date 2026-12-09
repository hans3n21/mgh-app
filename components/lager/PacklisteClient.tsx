'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { PackItem, PackOrder } from '@/lib/shop/types';
import { setProductStation, type Laufweg, type StationItem } from '@/lib/shop/laufweg';
import StockStepper from './StockStepper';
import Thumb from './Thumb';
import { readPicked, writePicked } from './packState';
import { saveStock } from './useShopData';

type SaveMark = 'saving' | 'saved' | 'error';

export default function PacklisteClient({ orderId }: { orderId: number }) {
  const [order, setOrder] = useState<PackOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Record<number, boolean>>({});
  const [stock, setStock] = useState<Record<number, number>>({}); // lineId -> geaenderter Bestand
  const [marks, setMarks] = useState<Record<number, SaveMark>>({});
  const [stations, setStations] = useState<StationItem[]>([]);
  const [placing, setPlacing] = useState<number | null>(null);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await fetch(`/api/shop/orders/${orderId}`, { cache: 'no-store' });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Bestellung nicht gefunden');
      setOrder(data);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [orderId]);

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
    const lw: Laufweg = await fetch('/api/shop/laufweg', { cache: 'no-store' }).then((r) => r.json());
    await fetch('/api/shop/laufweg', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(setProductStation(lw, productId, stationId)),
    });
    load();
  };

  if (error && !order) {
    return (
      <div className="flex flex-col gap-3">
        <Link href="/app/lager" className="min-h-10 text-sm text-slate-400">‹ Bestellungen</Link>
        <p className="rounded-xl border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">{error}</p>
      </div>
    );
  }
  if (!order) return <p className="p-4 text-sm text-slate-400">Packliste wird geladen …</p>;

  const total = order.items.length;
  const done = order.items.filter((i) => picked[i.lineId]).length;
  const allDone = total > 0 && done === total;

  return (
    <div className="pb-48">
      <div className="-mx-3 mb-3 bg-slate-900 px-4 pb-4 pt-2 sm:mx-0 sm:rounded-2xl">
        <Link href="/app/lager" className="inline-flex min-h-10 items-center text-sm text-slate-400">
          ‹ Bestellungen
        </Link>
        <h1 className="text-2xl font-bold text-slate-50">{order.shipping.name || order.shipping.company || 'Ohne Namen'}</h1>
        <p className="mt-1 text-sm leading-relaxed text-slate-300">
          {order.shipping.company && order.shipping.name && (
            <>
              {order.shipping.company}
              <br />
            </>
          )}
          {order.shipping.lines.map((l, i) => (
            <span key={i}>
              {l}
              <br />
            </span>
          ))}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          #{order.number}
          {order.shippingMethod && ` · ${order.shippingMethod}`}
        </p>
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
                <button
                  type="button"
                  onClick={() => toggle(item.lineId)}
                  aria-pressed={isPicked}
                  className="flex w-full items-center gap-3 text-left"
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 ${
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
                  <Thumb src={item.image} size={52} />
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
                  </span>
                </button>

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

      <div className="fixed inset-x-0 bottom-[84px] z-40 px-3 lg:bottom-4">
        <div className="mx-auto max-w-2xl rounded-2xl border border-slate-700 bg-slate-900 p-2 shadow-xl">
          <a
            href={order.adminUrl}
            target="_blank"
            rel="noreferrer"
            className={`flex min-h-12 items-center justify-center rounded-xl text-base font-semibold ${
              allDone ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            {allDone ? 'Alles drin – Label im Shop erstellen' : `Noch ${total - done} – Bestellung im Shop öffnen`}
          </a>
        </div>
      </div>
    </div>
  );
}
