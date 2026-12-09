'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { ShopProduct, ShopVariation } from '@/lib/shop/types';
import { placeCategories, placeProduct, setProductStation, type Placement, type StationItem } from '@/lib/shop/laufweg';
import StockStepper from './StockStepper';
import { formatPrice, thumbUrl, useShopData } from './useShopData';

interface Edit {
  id: number;
  parentId: number | null;
  stock: number;
  /** Bestand wurde im Shop bisher nicht gefuehrt: Speichern schaltet das ein. */
  untracked: boolean;
}

interface Row {
  product: ShopProduct;
  place: Placement;
  placeLabel: string;
  haystack: string;
  total: number | null;
}

const PAGE = 60;

function Thumb({ src, alt }: { src: string | null; alt: string }) {
  const [step, setStep] = useState(0); // 0 = Vorschaubild, 1 = Originalbild, 2 = keins
  if (!src || step === 2) {
    return <div className="h-12 w-12 shrink-0 rounded-lg bg-slate-800" aria-hidden="true" />;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={step === 0 ? thumbUrl(src)! : src}
      alt={alt}
      loading="lazy"
      onError={() => setStep((s) => s + 1)}
      className="h-12 w-12 shrink-0 rounded-lg bg-slate-800 object-cover"
    />
  );
}

function stockSum(p: ShopProduct): number | null {
  if (p.type === 'variable' && p.variations.some((v) => v.manageStock === true)) {
    return p.variations.reduce((a, v) => a + (v.manageStock === true ? v.stock ?? 0 : 0), 0);
  }
  return p.stock;
}

function priceLabel(p: ShopProduct): string {
  const prices = (p.variations.length ? p.variations.map((v) => v.price) : [p.price]).filter((x): x is number => x !== null);
  if (!prices.length) return formatPrice(p.price);
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  return lo === hi ? formatPrice(lo) : `${formatPrice(lo)} – ${formatPrice(hi)}`;
}

export default function InventurClient() {
  const { catalog, setCatalog, laufweg, updateLaufweg, error, refreshing, reload } = useShopData();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [edits, setEdits] = useState<Record<number, Edit>>({});
  const [limit, setLimit] = useState(PAGE);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const catNames = useMemo(() => new Map((catalog?.categories || []).map((c) => [c.id, c.name])), [catalog]);
  const stations = useMemo(
    () => (laufweg?.items || []).filter((i): i is StationItem => i.t === 's' && !i.ignore),
    [laufweg],
  );

  const rows = useMemo<Row[]>(() => {
    if (!catalog || !laufweg) return [];
    const placed = placeCategories(laufweg, catalog.categories);
    return catalog.products
      .map((product) => {
        const place = placeProduct(laufweg, placed, product.id, product.categoryIds);
        const via = place.viaCategoryId ? catNames.get(place.viaCategoryId) : null;
        const haystack = [product.name, product.sku, ...product.variations.flatMap((v) => [v.sku, v.label])]
          .join(' ')
          .toLowerCase();
        return {
          product,
          place,
          placeLabel: via ? `${place.stationName} · ${via}` : place.stationName,
          haystack,
          total: stockSum(product),
        };
      })
      .sort(
        (a, b) =>
          a.place.rank - b.place.rank ||
          (a.product.sku || a.product.name).localeCompare(b.product.sku || b.product.name, 'de', { numeric: true }),
      );
  }, [catalog, laufweg, catNames]);

  const needle = q.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!needle) return rows;
    const tokens = needle.split(/\s+/);
    return rows.filter((r) => tokens.every((t) => r.haystack.includes(t)));
  }, [rows, needle]);

  // Genau eine Artikelnummer getroffen: gleich aufklappen.
  const exact = useMemo(() => {
    if (!needle) return null;
    const hit = filtered.filter(
      (r) => r.product.sku.toLowerCase() === needle || r.product.variations.some((v) => v.sku.toLowerCase() === needle),
    );
    return hit.length === 1 ? hit[0].product.id : null;
  }, [filtered, needle]);

  useEffect(() => setLimit(PAGE), [needle]);

  const editCount = Object.keys(edits).length;
  const untrackedCount = Object.values(edits).filter((e) => e.untracked).length;
  useEffect(() => {
    if (!editCount) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [editCount]);

  const setStock = (id: number, parentId: number | null, original: number | null, stock: number) => {
    setEdits((cur) => {
      const next = { ...cur };
      if (original !== null && stock === original) delete next[id];
      else next[id] = { id, parentId, stock, untracked: original === null };
      return next;
    });
  };

  const save = async () => {
    const list = Object.values(edits);
    if (!list.length) return;
    setSaving(true);
    setNotice(null);
    const failed: string[] = [];
    const done = new Map<number, number | null>();
    try {
      for (let i = 0; i < list.length; i += 100) {
        const r = await fetch('/api/shop/stock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ updates: list.slice(i, i + 100).map(({ id, parentId, stock }) => ({ id, parentId, stock })) }),
        });
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || 'Speichern fehlgeschlagen');
        for (const res of data.results as { id: number; stock: number | null; error?: string }[]) {
          if (res.error) failed.push(res.error);
          else done.set(res.id, res.stock);
        }
      }
    } catch (e) {
      failed.push((e as Error).message);
    }
    if (done.size) {
      setCatalog((c) =>
        c && {
          ...c,
          products: c.products.map((p) => {
            const hitP = done.has(p.id);
            const hitV = p.variations.some((v) => done.has(v.id));
            if (!hitP && !hitV) return p;
            return {
              ...p,
              ...(hitP ? { stock: done.get(p.id)!, manageStock: true } : {}),
              variations: p.variations.map((v) => (done.has(v.id) ? { ...v, stock: done.get(v.id)!, manageStock: true as const } : v)),
            };
          }),
        },
      );
      setEdits((cur) => {
        const next = { ...cur };
        done.forEach((_, id) => delete next[id]);
        return next;
      });
    }
    setNotice(
      failed.length
        ? `Nicht alles gespeichert: ${failed[0]}`
        : `${done.size} ${done.size === 1 ? 'Bestand' : 'Bestände'} im Shop gespeichert.`,
    );
    setSaving(false);
  };

  if (error && !catalog) {
    return (
      <div className="rounded-xl border border-red-900 bg-red-950/40 p-4 text-sm text-red-200">
        Shop nicht erreichbar: {error}
        <button type="button" onClick={() => reload()} className="ml-2 underline">
          Nochmal versuchen
        </button>
      </div>
    );
  }
  if (!catalog || !laufweg) {
    return (
      <p className="p-4 text-sm text-slate-400">
        Shop-Katalog wird geladen … Beim allerersten Mal dauert das etwa eine Minute, danach geht es sofort.
      </p>
    );
  }

  const shown = filtered.slice(0, limit);
  const syncedAt = catalog.syncedAt ? new Date(catalog.syncedAt) : null;

  return (
    <div className="pb-44">
      <div className="sticky top-0 z-20 -mx-3 bg-slate-950/95 px-3 pb-2 pt-1 backdrop-blur sm:mx-0 sm:px-0">
        <label className="flex min-h-12 items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-slate-400" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Art.-Nr. (PUZ, HW, AP …) oder Name"
            aria-label="Produkt suchen"
            className="min-h-11 min-w-0 flex-1 bg-transparent text-base text-slate-100 outline-none placeholder:text-slate-500"
          />
          {q && (
            <button type="button" onClick={() => setQ('')} className="px-1 text-sm text-slate-400" aria-label="Suche leeren">
              ✕
            </button>
          )}
        </label>
        <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-slate-400">
          <span>
            {filtered.length} von {rows.length} Produkten
            {syncedAt && ` · Stand ${syncedAt.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`}
            {catalog.refreshing && ' · wird aufgefrischt'}
          </span>
          <button type="button" onClick={() => reload(true)} disabled={refreshing} className="min-h-8 rounded px-2 text-sky-400 disabled:text-slate-500">
            {refreshing ? 'Lädt …' : 'Neu laden'}
          </button>
        </div>
      </div>

      <ul className="flex flex-col gap-2">
        {shown.map((r, i) => {
          const p = r.product;
          const prev = shown[i - 1];
          const header = !needle && (!prev || prev.place.stationId !== r.place.stationId || prev.place.stationName !== r.place.stationName);
          const isOpen = !!open[p.id] || exact === p.id;
          const changedHere = !!edits[p.id] || p.variations.some((v) => edits[v.id]);
          return (
            <li key={p.id}>
              {header && (
                <div className="px-1 pb-1 pt-3 text-xs font-bold uppercase tracking-wide text-amber-300">{r.place.stationName}</div>
              )}
              <div className={`overflow-hidden rounded-xl border bg-slate-900 ${changedHere ? 'border-sky-700' : 'border-slate-800'}`}>
                <button
                  type="button"
                  onClick={() => setOpen((o) => ({ ...o, [p.id]: !isOpen }))}
                  aria-expanded={isOpen}
                  className="flex w-full items-center gap-3 p-2.5 text-left"
                >
                  <Thumb src={p.image} alt="" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[15px] font-semibold text-slate-100">{p.name}</span>
                    <span className="truncate text-xs text-slate-400">
                      {p.sku || 'ohne Art.-Nr.'} · {priceLabel(p)}
                      {p.variations.length > 0 && ` · ${p.variations.length} Varianten`}
                    </span>
                    <span className="truncate text-xs text-slate-500">
                      {needle ? r.placeLabel : r.placeLabel.split(' · ')[1] || r.placeLabel}
                      {p.status !== 'publish' && ` · ${p.status === 'draft' ? 'Entwurf' : p.status}`}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end">
                    <span className={`text-lg font-bold ${r.total === 0 ? 'text-red-400' : 'text-slate-100'}`}>{r.total ?? '–'}</span>
                    <span className="text-[11px] text-slate-500">Stk.</span>
                  </span>
                </button>
                {isOpen && (
                  <ProductDetail
                    product={p}
                    edits={edits}
                    setStock={setStock}
                    stations={stations}
                    override={laufweg.products[String(p.id)] || null}
                    setOverride={(sid) => updateLaufweg((lw) => setProductStation(lw, p.id, sid))}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {filtered.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((l) => l + PAGE)}
          className="mt-3 min-h-12 w-full rounded-xl border border-slate-700 text-sm font-semibold text-slate-200"
        >
          Weitere {Math.min(PAGE, filtered.length - limit)} anzeigen
        </button>
      )}
      {filtered.length === 0 && <p className="p-4 text-center text-sm text-slate-400">Nichts gefunden.</p>}

      {(editCount > 0 || notice) && (
        <div className="fixed inset-x-0 bottom-[84px] z-40 px-3 lg:bottom-4">
          <div className="mx-auto flex max-w-xl flex-col gap-2 rounded-2xl border border-slate-700 bg-slate-900 p-2 shadow-xl">
            {notice && <p className="px-2 pt-1 text-sm text-slate-300">{notice}</p>}
            {untrackedCount > 0 && (
              <p className="px-2 pt-1 text-xs text-amber-300">
                {untrackedCount} {untrackedCount === 1 ? 'Artikel wird' : 'Artikel werden'} dadurch im Shop mit Bestand geführt. Bei 0 Stück
                zeigt der Shop sie als „nicht vorrätig“.
              </p>
            )}
            {editCount > 0 && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEdits({})}
                  disabled={saving}
                  className="min-h-12 rounded-xl px-4 text-sm text-slate-300"
                >
                  Verwerfen
                </button>
                <button
                  type="button"
                  onClick={save}
                  disabled={saving}
                  className="min-h-12 flex-1 rounded-xl bg-sky-600 text-base font-semibold text-white disabled:opacity-60"
                >
                  {saving ? 'Speichert …' : `${editCount} ${editCount === 1 ? 'Änderung' : 'Änderungen'} in den Shop`}
                </button>
              </div>
            )}
            {!editCount && notice && (
              <button type="button" onClick={() => setNotice(null)} className="min-h-10 text-sm text-slate-400">
                OK
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ProductDetail({
  product: p,
  edits,
  setStock,
  stations,
  override,
  setOverride,
}: {
  product: ShopProduct;
  edits: Record<number, Edit>;
  setStock: (id: number, parentId: number | null, original: number | null, stock: number) => void;
  stations: StationItem[];
  override: string | null;
  setOverride: (stationId: string | null) => void;
}) {
  const [placing, setPlacing] = useState(false);
  const ownVariations = p.variations.filter((v) => v.manageStock === true || v.manageStock === false);
  const parentStock = p.type !== 'variable' || p.variations.length === 0 || p.variations.every((v) => v.manageStock === 'parent');

  const variationRow = (v: ShopVariation) => {
    const value = edits[v.id]?.stock ?? v.stock;
    return (
      <li key={v.id} className="flex items-center gap-2 border-t border-slate-800 py-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium text-slate-100">{v.label}</span>
          <span className="truncate text-xs text-slate-400">
            {v.sku || 'ohne Art.-Nr.'} · {formatPrice(v.price)}
          </span>
        </span>
        <StockStepper label={v.label} value={value} changed={!!edits[v.id]} onChange={(n) => setStock(v.id, p.id, v.stock, n)} />
      </li>
    );
  };

  return (
    <div className="border-t border-slate-800 px-3 pb-3">
      {parentStock && (
        <div className="flex items-center gap-2 py-2">
          <span className="flex-1 text-sm text-slate-300">
            {p.variations.length ? 'Bestand für alle Varianten' : 'Bestand'}
            {p.stock === null && <span className="block text-xs text-slate-500">im Shop bisher ohne Bestand</span>}
          </span>
          <StockStepper
            label={p.name}
            value={edits[p.id]?.stock ?? p.stock}
            changed={!!edits[p.id]}
            onChange={(n) => setStock(p.id, null, p.stock, n)}
          />
        </div>
      )}
      {!parentStock && <ul>{ownVariations.map(variationRow)}</ul>}

      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2">
        <button type="button" onClick={() => setPlacing((x) => !x)} className="min-h-9 text-sm text-sky-400">
          {override ? `Liegt woanders: ${stations.find((s) => s.id === override)?.name || override}` : 'Liegt woanders?'}
        </button>
        <Link href="/app/lager/laufweg" className="ml-auto min-h-9 text-xs leading-9 text-slate-500">
          Laufweg bearbeiten
        </Link>
      </div>
      {placing && (
        <div className="mt-1 flex flex-wrap gap-2">
          {stations.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setOverride(s.id);
                setPlacing(false);
              }}
              className={`min-h-10 rounded-lg px-3 text-sm ${override === s.id ? 'bg-sky-600 text-white' : 'border border-slate-700 bg-slate-800 text-slate-200'}`}
            >
              {s.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setOverride(null);
              setPlacing(false);
            }}
            className={`min-h-10 rounded-lg px-3 text-sm ${!override ? 'bg-sky-600 text-white' : 'border border-slate-700 bg-slate-800 text-slate-200'}`}
          >
            wie Kategorie
          </button>
        </div>
      )}
    </div>
  );
}
