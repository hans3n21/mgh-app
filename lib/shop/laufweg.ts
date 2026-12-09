// Laufweg durchs Lager: in welcher Reihenfolge liegen die Shop-Kategorien?
//
// Die Kollegin sortiert nur Kategorien (gut 20 Hauptkategorien statt 2.200
// Teile). Gespeichert wird eine flache Liste: Stationen (Links, Hinten, ...)
// und darunter die Kategorien, die dort liegen. Eine Unterkategorie ohne
// eigenen Eintrag liegt bei ihrer Hauptkategorie; bekommt sie einen eigenen
// Eintrag, ist sie "ausgelagert". Einzelne Produkte koennen zusaetzlich an eine
// andere Station gelegt werden.
//
// Reine Funktionen ohne Server-Abhaengigkeit: laufen im Server und im Handy.
import { z } from 'zod';
import type { ShopCategory } from './types';

export const stationItemSchema = z.object({
  t: z.literal('s'),
  id: z.string().min(1).max(40),
  name: z.string().min(1).max(60),
  /** Sammelkategorien ("Kein eigener Ort"): zaehlen nicht als Lagerort. */
  ignore: z.boolean().optional(),
});
export const categoryItemSchema = z.object({ t: z.literal('c'), id: z.number().int().positive() });
export const laufwegSchema = z.object({
  v: z.literal(1),
  items: z.array(z.discriminatedUnion('t', [stationItemSchema, categoryItemSchema])).max(2000),
  /** Produkt-ID -> Stations-ID ("Liegt woanders"). */
  products: z.record(z.string(), z.string()).default({}),
  updatedAt: z.string().optional(),
});

export type StationItem = z.infer<typeof stationItemSchema>;
export type CategoryItem = z.infer<typeof categoryItemSchema>;
export type LaufwegItem = StationItem | CategoryItem;
export type Laufweg = z.infer<typeof laufwegSchema>;

export const IGNORE_STATION_ID = 'kein-ort';

export function defaultLaufweg(): Laufweg {
  return {
    v: 1,
    items: [
      { t: 's', id: 'links', name: 'Links' },
      { t: 's', id: 'hinten', name: 'Hinten' },
      { t: 's', id: 'rechts', name: 'Rechts' },
      { t: 's', id: 'turm', name: 'Turm (Mitte)' },
      { t: 's', id: IGNORE_STATION_ID, name: 'Kein eigener Ort', ignore: true },
    ],
    products: {},
  };
}

/**
 * Raeumt eine gespeicherte Liste auf: Kategorien vor der ersten Station,
 * doppelte Eintraege und geloeschte Shop-Kategorien fliegen raus.
 */
export function normalizeLaufweg(lw: Laufweg, categories?: ShopCategory[]): Laufweg {
  const known = categories ? new Set(categories.map((c) => c.id)) : null;
  const seenCats = new Set<number>();
  const seenStations = new Set<string>();
  const items: LaufwegItem[] = [];
  for (const it of lw.items) {
    if (it.t === 's') {
      if (seenStations.has(it.id)) continue;
      seenStations.add(it.id);
      items.push(it);
    } else {
      if (!seenStations.size || seenCats.has(it.id)) continue;
      if (known && !known.has(it.id)) continue;
      seenCats.add(it.id);
      items.push(it);
    }
  }
  const products: Record<string, string> = {};
  for (const [pid, sid] of Object.entries(lw.products || {})) if (seenStations.has(sid)) products[pid] = sid;
  return { ...lw, items, products };
}

export interface Placement {
  /** Sortierschluessel entlang des Laufwegs (kleiner = frueher). */
  rank: number;
  stationId: string | null; // null = noch nicht einsortiert
  stationName: string;
  /** Die Kategorie, deren Eintrag den Ort bestimmt (Haupt- oder ausgelagerte Unterkategorie). */
  viaCategoryId: number | null;
  ignore: boolean;
}

export const UNSORTED: Placement = {
  rank: Number.MAX_SAFE_INTEGER,
  stationId: null,
  stationName: 'Noch nicht einsortiert',
  viaCategoryId: null,
  ignore: false,
};

/** Ort jeder Kategorie: eigener Eintrag, sonst der naechste Vorfahr mit Eintrag. */
export function placeCategories(lw: Laufweg, categories: ShopCategory[]): Map<number, Placement> {
  const direct = new Map<number, Placement>();
  let station: StationItem | null = null;
  lw.items.forEach((it, index) => {
    if (it.t === 's') {
      station = it;
      return;
    }
    if (!station) return;
    const s = station as StationItem;
    direct.set(it.id, { rank: index, stationId: s.id, stationName: s.name, viaCategoryId: it.id, ignore: !!s.ignore });
  });
  const byId = new Map(categories.map((c) => [c.id, c]));
  const out = new Map<number, Placement>();
  const resolve = (id: number, guard = 0): Placement => {
    const cached = out.get(id);
    if (cached) return cached;
    const own = direct.get(id);
    const cat = byId.get(id);
    const p = own ?? (cat && cat.parent && guard < 10 ? resolve(cat.parent, guard + 1) : UNSORTED);
    out.set(id, p);
    return p;
  };
  for (const c of categories) resolve(c.id);
  return out;
}

/**
 * Ort eines Produkts. Steckt es in mehreren Kategorien, gewinnt die, die im
 * Laufweg zuerst kommt; Sammelkategorien ("Kein eigener Ort") zaehlen nur,
 * wenn das Produkt sonst nirgends liegt.
 */
export function placeProduct(
  lw: Laufweg,
  placed: Map<number, Placement>,
  productId: number,
  categoryIds: number[],
): Placement {
  const override = lw.products[String(productId)];
  if (override) {
    const index = lw.items.findIndex((it) => it.t === 's' && it.id === override);
    const s = lw.items[index] as StationItem | undefined;
    if (s) return { rank: index + 0.5, stationId: s.id, stationName: s.name, viaCategoryId: null, ignore: !!s.ignore };
  }
  let best: Placement | null = null;
  let fallback: Placement | null = null;
  for (const id of categoryIds) {
    const p = placed.get(id) ?? UNSORTED;
    if (p.ignore) {
      if (!fallback || p.rank < fallback.rank) fallback = p;
      continue;
    }
    if (!best || p.rank < best.rank) best = p;
  }
  return best ?? fallback ?? UNSORTED;
}

/** Hauptkategorien (und ausgelagerte Unterkategorien) ohne Platz im Laufweg. */
export function unsortedTopCategories(lw: Laufweg, categories: ShopCategory[]): ShopCategory[] {
  const inList = new Set(lw.items.filter((i): i is CategoryItem => i.t === 'c').map((i) => i.id));
  return categories.filter((c) => c.parent === 0 && !inList.has(c.id));
}

/** Verschiebt einen Block (Station samt ihrer Kategorien) um eine Station nach oben/unten. */
export function moveStation(lw: Laufweg, stationId: string, dir: -1 | 1): Laufweg {
  const blocks: LaufwegItem[][] = [];
  for (const it of lw.items) {
    if (it.t === 's') blocks.push([it]);
    else blocks[blocks.length - 1]?.push(it);
  }
  const i = blocks.findIndex((b) => b[0].t === 's' && b[0].id === stationId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= blocks.length) return lw;
  [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
  return { ...lw, items: blocks.flat() };
}

/** Legt eine Kategorie ans Ende einer Station (vorhandenen Eintrag vorher entfernen). */
export function putCategory(lw: Laufweg, categoryId: number, stationId: string): Laufweg {
  const items = lw.items.filter((it) => !(it.t === 'c' && it.id === categoryId));
  const start = items.findIndex((it) => it.t === 's' && it.id === stationId);
  if (start < 0) return lw;
  let end = start + 1;
  while (end < items.length && items[end].t === 'c') end++;
  items.splice(end, 0, { t: 'c', id: categoryId });
  return { ...lw, items };
}

export function removeCategory(lw: Laufweg, categoryId: number): Laufweg {
  return { ...lw, items: lw.items.filter((it) => !(it.t === 'c' && it.id === categoryId)) };
}

/** Verschiebt einen Eintrag in der flachen Liste (Ziehen). Index 0 bleibt eine Station. */
export function moveItem(lw: Laufweg, from: number, to: number): Laufweg {
  if (from === to || from < 0 || from >= lw.items.length) return lw;
  const items = lw.items.slice();
  const [it] = items.splice(from, 1);
  const target = Math.max(1, Math.min(to, items.length));
  items.splice(target, 0, it);
  return { ...lw, items };
}

export function setProductStation(lw: Laufweg, productId: number, stationId: string | null): Laufweg {
  const products = { ...lw.products };
  if (stationId) products[String(productId)] = stationId;
  else delete products[String(productId)];
  return { ...lw, products };
}
