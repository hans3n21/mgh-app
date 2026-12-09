'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ShopCatalog } from '@/lib/shop/types';
import type { Laufweg } from '@/lib/shop/laufweg';

export interface CatalogResponse extends ShopCatalog {
  refreshing?: boolean;
  lastError?: string | null;
}

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

/** Katalog + Laufweg laden; Laufweg-Aenderungen werden kurz gesammelt und gespeichert. */
export function useShopData() {
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [laufweg, setLaufwegState] = useState<Laufweg | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<Laufweg | null>(null);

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
      setLaufwegState((cur) => (pending.current ? cur : l));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const flush = useCallback(async () => {
    const lw = pending.current;
    if (!lw) return;
    pending.current = null;
    setSaveState('saving');
    try {
      const r = await fetch('/api/shop/laufweg', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(lw),
      });
      if (!r.ok) throw new Error();
      setSaveState('saved');
    } catch {
      setSaveState('error');
    }
  }, []);

  /** Aendert den Laufweg sofort auf dem Bildschirm und speichert kurz danach. */
  const updateLaufweg = useCallback(
    (fn: (lw: Laufweg) => Laufweg) => {
      setLaufwegState((cur) => {
        if (!cur) return cur;
        const next = fn(cur);
        pending.current = next;
        return next;
      });
      setSaveState('saving');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, 500);
    },
    [flush],
  );

  // Beim Verlassen nichts verlieren.
  useEffect(() => {
    const onHide = () => {
      if (pending.current) {
        navigator.sendBeacon?.(
          '/api/shop/laufweg?beacon=1',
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
