'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ShopCatalog } from '@/lib/shop/types';
import type { Laufweg } from '@/lib/shop/laufweg';

export interface CatalogResponse extends ShopCatalog {
  refreshing?: boolean;
  lastError?: string | null;
}

/** conflict = jemand anderes hat gespeichert; der neue Stand ist geladen, die eigene Aenderung nicht. */
export type SaveState = 'idle' | 'saving' | 'saved' | 'error' | 'conflict';

type LaufwegOp = { fn: (lw: Laufweg) => Laufweg; rebase: boolean };

/**
 * Katalog + Laufweg laden; Laufweg-Aenderungen werden kurz gesammelt und
 * gespeichert. Gespeichert wird nur, wenn niemand anderes seit dem Laden
 * gespeichert hat (base = updatedAt). Sonst: Aenderungen, die nur einzelne
 * Teile betreffen (rebase), werden auf den neuen Stand angewandt und erneut
 * gespeichert; alles andere wird verworfen und der neue Stand angezeigt.
 */
export function useShopData() {
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [laufweg, setLaufwegState] = useState<Laufweg | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<Laufweg | null>(null);
  const ops = useRef<LaufwegOp[]>([]);
  const base = useRef<string>('');
  const inFlight = useRef<Promise<void> | null>(null);

  const load = useCallback(async (refresh = false) => {
    setError(null);
    if (refresh) setRefreshing(true);
    try {
      const [c, l] = await Promise.all([
        fetch('/api/shop/catalog' + (refresh ? '?refresh=1' : ''), { cache: 'no-store' }).then(async (r) => {
          const data = await r.json();
          if (!r.ok) throw new Error(data.error || 'Shop nicht erreichbar');
          return data as CatalogResponse;
        }),
        fetch('/api/shop/laufweg', { cache: 'no-store' }).then((r) => r.json() as Promise<Laufweg>),
      ]);
      setCatalog(c);
      if (!pending.current && !inFlight.current) {
        base.current = l.updatedAt ?? '';
        setLaufwegState(l);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const send = useCallback(async (lw: Laufweg, sentOps: LaufwegOp[], retry: boolean): Promise<void> => {
    const r = await fetch(`/api/shop/laufweg?base=${encodeURIComponent(base.current)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(lw),
    });
    if (r.status === 409) {
      const { current } = (await r.json()) as { current: Laufweg };
      base.current = current.updatedAt ?? '';
      if (retry && sentOps.length > 0 && sentOps.every((o) => o.rebase)) {
        const rebased = sentOps.reduce((acc, o) => o.fn(acc), current);
        setLaufwegState(rebased);
        return send(rebased, sentOps, false);
      }
      // Nicht ueberschreiben: den Stand der anderen uebernehmen.
      ops.current = [];
      pending.current = null;
      setLaufwegState(current);
      setSaveState('conflict');
      return;
    }
    if (!r.ok) throw new Error();
    const saved = (await r.json()) as Laufweg;
    base.current = saved.updatedAt ?? '';
    setSaveState(pending.current ? 'saving' : 'saved');
  }, []);

  const flush = useCallback(async () => {
    // Nacheinander speichern, damit jede Speicherung vom vorigen Stand ausgeht.
    while (inFlight.current) await inFlight.current;
    const lw = pending.current;
    if (!lw) return;
    const sentOps = ops.current;
    pending.current = null;
    ops.current = [];
    setSaveState('saving');
    inFlight.current = send(lw, sentOps, true)
      .catch(() => setSaveState('error'))
      .finally(() => {
        inFlight.current = null;
      });
    await inFlight.current;
  }, [send]);

  /** Aendert den Laufweg sofort auf dem Bildschirm und speichert kurz danach. */
  const updateLaufweg = useCallback(
    (fn: (lw: Laufweg) => Laufweg, opts: { rebase?: boolean } = {}) => {
      setLaufwegState((cur) => {
        if (!cur) return cur;
        const next = fn(cur);
        pending.current = next;
        return next;
      });
      ops.current.push({ fn, rebase: !!opts.rebase });
      setSaveState('saving');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, 500);
    },
    [flush],
  );

  // Beim Verlassen nichts verlieren (auch hier nur, wenn niemand dazwischen gespeichert hat).
  useEffect(() => {
    const onHide = () => {
      if (pending.current) {
        navigator.sendBeacon?.(
          `/api/shop/laufweg?beacon=1&base=${encodeURIComponent(base.current)}`,
          new Blob([JSON.stringify(pending.current)], { type: 'application/json' }),
        );
      }
    };
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      if (timer.current) clearTimeout(timer.current);
      flush();
    };
  }, [flush]);

  return { catalog, setCatalog, laufweg, updateLaufweg, error, refreshing, reload: load, saveState };
}

export function formatPrice(n: number | null): string {
  if (n === null) return '–';
  return n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
}

/** WordPress legt meist eine 150er-Vorschau neben das Bild; die laedt am Handy schneller. */
/**
 * Produktbild verkleinert ueber den Bild-Optimierer der App (next.config:
 * images). Der Shop hat keine kleinen Vorschauen unter festem Namen und
 * verbietet dem Browser das Zwischenspeichern; die App verkleinert jedes Bild
 * einmal und haelt es dann 30 Tage vor. width muss in images.imageSizes oder
 * deviceSizes stehen (96, 128, 1200 ...).
 */
export function optimizedImageUrl(src: string, width: number): string {
  return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=70`;
}

export interface StockResult {
  id: number;
  stock: number | null;
  error?: string;
}

/** Bestaende in den Shop schreiben (max. 100 je Aufruf). */
export async function saveStock(updates: { id: number; parentId: number | null; stock: number }[]): Promise<StockResult[]> {
  const r = await fetch('/api/shop/stock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ updates }),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || 'Speichern fehlgeschlagen');
  return data.results as StockResult[];
}
