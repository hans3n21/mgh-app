'use client';

import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { ShopCategory } from '@/lib/shop/types';
import LagerPlan from './LagerPlan';
import {
  moveItem,
  moveStation,
  placeCategories,
  putCategory,
  removeCategory,
  setProductStation,
  unsortedTopCategories,
  type Laufweg,
  type StationItem,
} from '@/lib/shop/laufweg';
import { useShopData } from './useShopData';

const chip = (active: boolean) =>
  `min-h-10 rounded-lg px-3 text-sm ${active ? 'bg-sky-600 text-white' : 'border border-slate-700 bg-slate-800 text-slate-200'}`;

function GripIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M5 8h14M5 12h14M5 16h14" />
    </svg>
  );
}

export default function LaufwegClient() {
  const { catalog, laufweg, updateLaufweg, error, saveState } = useShopData();
  const [openCat, setOpenCat] = useState<Record<number, boolean>>({});
  const [placing, setPlacing] = useState<string | null>(null); // "c:<id>" oder "s:<id>"
  const [renaming, setRenaming] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const rowEls = useRef(new Map<number, HTMLElement>());

  const byId = useMemo(() => new Map((catalog?.categories || []).map((c) => [c.id, c])), [catalog]);
  const children = useMemo(() => {
    const m = new Map<number, ShopCategory[]>();
    for (const c of catalog?.categories || []) m.set(c.parent, [...(m.get(c.parent) || []), c]);
    m.forEach((list) => list.sort((a, b) => a.name.localeCompare(b.name, 'de')));
    return m;
  }, [catalog]);
  const placed = useMemo(
    () => (catalog && laufweg ? placeCategories(laufweg, catalog.categories) : new Map()),
    [catalog, laufweg],
  );
  const stations = useMemo(() => (laufweg?.items || []).filter((i): i is StationItem => i.t === 's'), [laufweg]);
  const productNames = useMemo(() => new Map((catalog?.products || []).map((p) => [String(p.id), p])), [catalog]);

  if (error && !catalog) return <p className="p-4 text-sm text-red-300">Shop nicht erreichbar: {error}</p>;
  if (!catalog || !laufweg) return <p className="p-4 text-sm text-slate-400">Kategorien werden geladen …</p>;

  const unsorted = unsortedTopCategories(laufweg, catalog.categories);
  const topOf = (c: ShopCategory): ShopCategory => {
    let cur = c;
    for (let i = 0; i < 10 && cur.parent; i++) cur = byId.get(cur.parent) || cur;
    return cur;
  };
  const descendants = (id: number, depth = 1): { cat: ShopCategory; depth: number }[] =>
    (children.get(id) || []).flatMap((c) => [{ cat: c, depth }, ...descendants(c.id, depth + 1)]);
  const change = (fn: (lw: Laufweg) => Laufweg) => updateLaufweg(fn);

  // ---- Ziehen am Griff (Finger oder Maus) ----
  const onGripDown = (e: ReactPointerEvent, index: number) => {
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setPlacing(null);
    setDrag({ from: index, to: index });
  };
  const onGripMove = (e: ReactPointerEvent) => {
    if (!drag) return;
    const y = e.clientY;
    let to = laufweg.items.length;
    for (let i = 0; i < laufweg.items.length; i++) {
      const el = rowEls.current.get(i);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (y < r.top + r.height / 2) {
        to = i;
        break;
      }
    }
    if (y < 90) window.scrollBy(0, -12);
    else if (y > window.innerHeight - 140) window.scrollBy(0, 12);
    if (to !== drag.to) setDrag({ ...drag, to });
  };
  const onGripUp = () => {
    if (!drag) return;
    const { from, to } = drag;
    setDrag(null);
    const target = to > from ? to - 1 : to;
    if (target !== from) change((lw) => moveItem(lw, from, target));
  };
  const gripProps = (index: number) => ({
    onPointerDown: (e: ReactPointerEvent) => onGripDown(e, index),
    onPointerMove: onGripMove,
    onPointerUp: onGripUp,
    onPointerCancel: () => setDrag(null),
    style: { touchAction: 'none' as const },
    className: 'flex h-12 w-10 shrink-0 cursor-grab items-center justify-center text-slate-500 active:cursor-grabbing',
    'aria-label': 'Ziehen zum Verschieben',
  });

  const stationChips = (current: string | null, onPick: (sid: string) => void, extra?: React.ReactNode) => (
    <div className="flex flex-wrap gap-2 px-2 pb-2">
      {stations.map((s) => (
        <button key={s.id} type="button" onClick={() => onPick(s.id)} className={chip(current === s.id)}>
          {s.name}
        </button>
      ))}
      {extra}
    </div>
  );

  const dropLine = (i: number) =>
    drag && drag.to === i && drag.to !== drag.from && drag.to !== drag.from + 1 ? (
      <div className="-my-1 h-1 rounded bg-sky-500" aria-hidden="true" />
    ) : null;

  let currentStation: StationItem | null = null;

  return (
    <div className="pb-32">
      <div className="mb-3 flex items-start justify-between gap-3">
        <p className="text-sm text-slate-400">
          Hauptkategorien am Griff in Laufrichtung ziehen. Liegt eine Unterkategorie woanders: Kategorie aufklappen und Ort wählen.
        </p>
        <span className="shrink-0 pt-0.5 text-xs text-slate-500" aria-live="polite">
          {saveState === 'saving' ? 'Speichert …' : saveState === 'saved' ? 'Gespeichert' : saveState === 'error' ? 'Nicht gespeichert!' : ''}
        </span>
      </div>
      {saveState === 'conflict' && (
        <p role="alert" className="mb-3 rounded-xl border border-amber-700 bg-amber-950/40 p-3 text-sm text-amber-100">
          Jemand anderes hat den Laufweg gerade geändert. Sein Stand ist jetzt geladen, deine letzte Änderung wurde nicht gespeichert. Bitte noch einmal machen.
        </p>
      )}

      <LagerPlan
        items={laufweg.items}
        onPick={(id) => document.getElementById(`station-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
      />

      {unsorted.length > 0 && (
        <section className="mb-4 rounded-xl border border-amber-800/60 bg-amber-950/30 p-2">
          <h2 className="px-1 pb-1 text-sm font-bold text-amber-200">Noch nicht einsortiert ({unsorted.length})</h2>
          <p className="px-1 pb-2 text-xs text-amber-100/70">Antippen, wo die Kategorie liegt. Teile daraus stehen sonst am Ende jeder Packliste.</p>
          <ul className="flex flex-col gap-2">
            {unsorted.map((c) => (
              <li key={c.id} className="rounded-lg bg-slate-900">
                <div className="px-3 pb-1 pt-2 text-[15px] font-semibold text-slate-100">
                  {c.name} <span className="text-xs font-normal text-slate-500">· {c.count} Produkte</span>
                </div>
                {stationChips(null, (sid) => change((lw) => putCategory(lw, c.id, sid)))}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-col gap-2">
        {laufweg.items.map((it, index) => {
          if (it.t === 's') {
            currentStation = it;
            const sIdx = stations.findIndex((s) => s.id === it.id);
            const count = (() => {
              let n = 0;
              for (let j = index + 1; j < laufweg.items.length && laufweg.items[j].t === 'c'; j++) n++;
              return n;
            })();
            return (
              <div key={`s:${it.id}`} id={`station-${it.id}`} className="scroll-mt-4" ref={(el) => void (el ? rowEls.current.set(index, el) : rowEls.current.delete(index))}>
                {dropLine(index)}
                <div className="flex items-center gap-2 px-1 pt-4">
                  <span
                    className={`flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-xs font-bold ${
                      it.ignore ? 'bg-slate-700 text-slate-200' : 'bg-amber-300 text-amber-950'
                    }`}
                  >
                    {it.ignore ? '–' : sIdx + 1}
                  </span>
                  {renaming === it.id ? (
                    <input
                      autoFocus
                      defaultValue={it.name}
                      maxLength={60}
                      aria-label="Name der Station"
                      onBlur={(e) => {
                        const name = e.target.value.trim();
                        if (name) change((lw) => ({ ...lw, items: lw.items.map((x) => (x.t === 's' && x.id === it.id ? { ...x, name } : x)) }));
                        setRenaming(null);
                      }}
                      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                      className="min-h-10 flex-1 rounded-lg border border-slate-600 bg-slate-900 px-2 text-base text-slate-100"
                    />
                  ) : (
                    <button type="button" onClick={() => setRenaming(it.id)} className="min-h-10 flex-1 text-left text-base font-bold text-slate-100">
                      {it.name} <span className="text-xs font-normal text-slate-500">· {count}</span>
                    </button>
                  )}
                  {!it.ignore && (
                    <>
                      <button type="button" onClick={() => change((lw) => moveStation(lw, it.id, -1))} aria-label={`${it.name} früher im Laufweg`} className="h-10 w-10 rounded-lg border border-slate-700 text-slate-300">
                        ↑
                      </button>
                      <button type="button" onClick={() => change((lw) => moveStation(lw, it.id, 1))} aria-label={`${it.name} später im Laufweg`} className="h-10 w-10 rounded-lg border border-slate-700 text-slate-300">
                        ↓
                      </button>
                    </>
                  )}
                </div>
                {it.ignore && (
                  <p className="px-1 pt-1 text-xs text-slate-500">
                    Sammelkategorien wie 7-String oder Restposten. Teile darin zählen dort, wo ihre andere Kategorie liegt.
                  </p>
                )}
              </div>
            );
          }

          const cat = byId.get(it.id);
          if (!cat) return null;
          const station = currentStation as StationItem | null;
          const isTop = cat.parent === 0;
          const subs = isTop ? descendants(cat.id) : [];
          const movedOut = subs.filter((s) => placed.get(s.cat.id)?.viaCategoryId === s.cat.id).length;
          const isOpen = !!openCat[cat.id];
          const key = `c:${cat.id}`;
          const dragging = drag?.from === index;
          return (
            <div key={key} ref={(el) => void (el ? rowEls.current.set(index, el) : rowEls.current.delete(index))}>
              {dropLine(index)}
              <div
                className={`rounded-xl ${isTop ? 'border border-slate-800 bg-slate-900' : 'border border-dashed border-sky-700 bg-sky-950/40'} ${
                  dragging ? 'opacity-40' : ''
                }`}
              >
                <div className="flex items-center gap-1 pr-1">
                  <span {...gripProps(index)}>
                    <GripIcon />
                  </span>
                  <button
                    type="button"
                    onClick={() => (subs.length ? setOpenCat((o) => ({ ...o, [cat.id]: !isOpen })) : setPlacing(placing === key ? null : key))}
                    aria-expanded={subs.length ? isOpen : undefined}
                    className="flex min-h-12 min-w-0 flex-1 flex-col justify-center py-1 text-left"
                  >
                    <span className="truncate text-[15px] font-semibold text-slate-100">{cat.name}</span>
                    <span className="truncate text-xs text-slate-400">
                      {isTop
                        ? `${cat.count} Produkte${subs.length ? ` · ${subs.length} Unterkat.` : ''}${movedOut ? ` · ${movedOut} ausgelagert` : ''}`
                        : `ausgelagert aus ${topOf(cat).name}`}
                    </span>
                  </button>
                  <button type="button" onClick={() => setPlacing(placing === key ? null : key)} className="min-h-10 shrink-0 rounded-lg border border-slate-700 px-3 text-sm text-slate-200">
                    Ort
                  </button>
                </div>
                {placing === key &&
                  stationChips(
                    station?.id ?? null,
                    (sid) => {
                      change((lw) => putCategory(lw, cat.id, sid));
                      setPlacing(null);
                    },
                    <button
                      type="button"
                      onClick={() => {
                        change((lw) => removeCategory(lw, cat.id));
                        setPlacing(null);
                      }}
                      className={chip(false)}
                    >
                      {isTop ? 'Nicht einsortiert' : `zurück zu ${topOf(cat).name}`}
                    </button>,
                  )}
                {isOpen && subs.length > 0 && (
                  <ul className="border-t border-slate-800 py-1">
                    {subs.map(({ cat: s, depth }) => {
                      const p = placed.get(s.id);
                      const own = p?.viaCategoryId === s.id;
                      const elsewhere = p && p.viaCategoryId !== cat.id && p.stationId !== station?.id;
                      const sKey = `c:${s.id}`;
                      return (
                        <li key={s.id} className="border-b border-slate-800/60 last:border-0">
                          <div className="flex items-center gap-2 py-1 pr-2" style={{ paddingLeft: 12 + depth * 14 }}>
                            <span className="min-w-0 flex-1 truncate text-sm text-slate-200">
                              {s.name} <span className="text-xs text-slate-500">· {s.count}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setPlacing(placing === sKey ? null : sKey)}
                              className={`min-h-9 shrink-0 rounded-full px-3 text-xs font-semibold ${
                                own || elsewhere ? 'bg-sky-600 text-white' : 'border border-slate-700 text-slate-300'
                              }`}
                            >
                              {own || elsewhere ? `→ ${p?.stationName}` : 'hier'}
                            </button>
                          </div>
                          {placing === sKey &&
                            stationChips(
                              own ? p?.stationId ?? null : null,
                              (sid) => {
                                change((lw) => putCategory(lw, s.id, sid));
                                setPlacing(null);
                              },
                              <button
                                type="button"
                                onClick={() => {
                                  change((lw) => removeCategory(lw, s.id));
                                  setPlacing(null);
                                }}
                                className={chip(!own)}
                              >
                                wie {cat.name}
                              </button>,
                            )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          );
        })}
        {dropLine(laufweg.items.length)}
      </div>

      {Object.keys(laufweg.products).length > 0 && (
        <section className="mt-6">
          <h2 className="px-1 pb-1 text-base font-bold text-slate-100">Einzelne Teile woanders</h2>
          <p className="px-1 pb-2 text-xs text-slate-500">Gesetzt in der Inventur mit „Liegt woanders?“.</p>
          <ul className="flex flex-col gap-2">
            {Object.entries(laufweg.products).map(([pid, sid]) => {
              const p = productNames.get(pid);
              return (
                <li key={pid} className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 p-2 pl-3">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-semibold text-slate-100">{p?.name || `Produkt ${pid}`}</span>
                    <span className="truncate text-xs text-slate-500">{p?.sku}</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-sky-900 px-3 py-1 text-xs font-semibold text-sky-100">
                    {stations.find((s) => s.id === sid)?.name || sid}
                  </span>
                  <button
                    type="button"
                    onClick={() => change((lw) => setProductStation(lw, Number(pid), null))}
                    aria-label="Ausnahme entfernen"
                    className="h-10 w-10 shrink-0 rounded-lg text-slate-400"
                  >
                    ✕
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
