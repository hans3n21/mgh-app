// Produktkatalog des Shops im Speicher des App-Servers.
//
// Der Shop hat ~2.200 Produkte plus Varianten. Sie bei jedem Handy-Aufruf neu
// aus WooCommerce zu holen, dauert zu lange (Varianten brauchen einen Aufruf je
// Produkt). Die App laeuft als Dauerprozess, also halten wir den Katalog im
// Speicher, frischen ihn im Hintergrund auf und legen eine Kopie als Datei ab,
// damit nach einem Neustart sofort etwas da ist.
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { mapLimit, wooGetAll, wooPost } from './woo-api';
import type { ShopCatalog, ShopCategory, ShopProduct, ShopVariation } from './types';

const MAX_AGE_MS = 15 * 60 * 1000;
const SNAPSHOT = path.join(os.tmpdir(), 'mgh-app-shop-catalog.json');

interface State {
  catalog: ShopCatalog | null;
  loading: Promise<ShopCatalog> | null;
  lastError: string | null;
}

const g = globalThis as unknown as { __mghShopCatalog?: State };
const state: State = (g.__mghShopCatalog ??= { catalog: null, loading: null, lastError: null });

// ---- Rohdaten aus WooCommerce -------------------------------------------------

interface WooCategory { id: number; name: string; parent: number; count: number }
interface WooImage { src: string }
interface WooProduct {
  id: number; name: string; sku: string; type: string; status: string;
  price: string; stock_quantity: number | null; manage_stock: boolean; stock_status: string;
  categories: { id: number }[]; images: WooImage[];
}
interface WooVariation {
  id: number; sku: string; price: string; stock_quantity: number | null;
  manage_stock: boolean | 'parent'; stock_status: string;
  attributes: { name: string; option: string }[]; image: WooImage | null;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function decodeEntities(s: string): string {
  return (s || '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

function num(v: string | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function mapVariation(v: WooVariation): ShopVariation {
  return {
    id: v.id,
    sku: v.sku || '',
    label: (v.attributes || []).map((a) => a.option).filter(Boolean).join(' · ') || 'Variante',
    price: num(v.price),
    stock: v.manage_stock === true ? v.stock_quantity ?? 0 : null,
    manageStock: v.manage_stock,
    stockStatus: v.stock_status,
    image: v.image?.src || null,
  };
}

function mapProduct(p: WooProduct, variations: WooVariation[]): ShopProduct {
  return {
    id: p.id,
    name: decodeEntities(p.name),
    sku: p.sku || '',
    type: p.type,
    status: p.status,
    price: num(p.price),
    stock: p.manage_stock ? p.stock_quantity ?? 0 : null,
    manageStock: !!p.manage_stock,
    stockStatus: p.stock_status,
    categoryIds: (p.categories || []).map((c) => c.id),
    image: p.images?.[0]?.src || null,
    variations: variations.map(mapVariation),
  };
}

async function fetchCatalog(): Promise<ShopCatalog> {
  const [cats, products] = await Promise.all([
    wooGetAll<WooCategory>('/products/categories', { _fields: 'id,name,parent,count' }),
    wooGetAll<WooProduct>('/products', {
      status: 'any',
      _fields: 'id,name,sku,type,status,price,stock_quantity,manage_stock,stock_status,categories,images',
    }),
  ]);
  const variable = products.filter((p) => p.type === 'variable');
  const variationLists = await mapLimit(variable, 8, (p) =>
    wooGetAll<WooVariation>(`/products/${p.id}/variations`, {
      _fields: 'id,sku,price,stock_quantity,manage_stock,stock_status,attributes,image',
    }),
  );
  const varsById = new Map(variable.map((p, i) => [p.id, variationLists[i]]));
  const categories: ShopCategory[] = cats.map((c) => ({ id: c.id, name: decodeEntities(c.name), parent: c.parent, count: c.count }));
  return {
    syncedAt: new Date().toISOString(),
    categories,
    products: products.filter((p) => p.status !== 'trash').map((p) => mapProduct(p, varsById.get(p.id) || [])),
  };
}

// ---- Zwischenspeicher ---------------------------------------------------------

async function readSnapshot(): Promise<ShopCatalog | null> {
  try {
    const data = JSON.parse(await fs.readFile(SNAPSHOT, 'utf8')) as ShopCatalog;
    return Array.isArray(data.products) ? data : null;
  } catch {
    return null;
  }
}

async function writeSnapshot(c: ShopCatalog) {
  try {
    await fs.writeFile(SNAPSHOT, JSON.stringify(c), 'utf8');
  } catch (e) {
    console.warn('[shop] Katalog-Kopie konnte nicht geschrieben werden:', (e as Error).message);
  }
}

/** Laedt den Katalog neu aus dem Shop. Laeuft schon ein Abgleich, wird auf ihn gewartet. */
export function refreshCatalog(): Promise<ShopCatalog> {
  if (state.loading) return state.loading;
  const started = Date.now();
  state.loading = fetchCatalog()
    .then(async (c) => {
      state.catalog = c;
      state.lastError = null;
      console.log(`[shop] Katalog geladen: ${c.products.length} Produkte in ${Math.round((Date.now() - started) / 1000)} s`);
      await writeSnapshot(c);
      return c;
    })
    .catch((e) => {
      state.lastError = (e as Error).message;
      throw e;
    })
    .finally(() => {
      state.loading = null;
    });
  return state.loading;
}

export interface CatalogStatus {
  catalog: ShopCatalog;
  refreshing: boolean;
  lastError: string | null;
}

/**
 * Liefert den Katalog sofort, wenn einer da ist (auch wenn er aelter ist; dann
 * wird im Hintergrund aufgefrischt). Nur beim allerersten Mal wird gewartet.
 */
export async function getCatalog(opts: { force?: boolean } = {}): Promise<CatalogStatus> {
  if (!state.catalog) state.catalog = await readSnapshot();
  if (opts.force) {
    await refreshCatalog();
  } else if (!state.catalog) {
    await refreshCatalog();
  } else {
    const age = Date.now() - new Date(state.catalog.syncedAt || 0).getTime();
    if (age > MAX_AGE_MS) refreshCatalog().catch(() => {});
  }
  return { catalog: state.catalog!, refreshing: !!state.loading, lastError: state.lastError };
}

// ---- Bestand aendern ---------------------------------------------------------

export interface StockUpdate {
  /** Produkt- oder Varianten-ID. */
  id: number;
  /** Bei Varianten: ID des Hauptprodukts. */
  parentId: number | null;
  stock: number;
}

interface WooBatchResult { update?: { id: number; stock_quantity: number | null; error?: { message: string } }[] }

/**
 * Schreibt neue Bestaende in den Shop (manage_stock wird dabei eingeschaltet)
 * und traegt sie im Zwischenspeicher nach. Gibt die vom Shop bestaetigten
 * Werte zurueck.
 */
export async function updateStock(updates: StockUpdate[]): Promise<{ id: number; stock: number | null; error?: string }[]> {
  const groups = new Map<string, StockUpdate[]>();
  for (const u of updates) {
    const key = u.parentId ? `/products/${u.parentId}/variations/batch` : '/products/batch';
    groups.set(key, [...(groups.get(key) || []), u]);
  }
  const results: { id: number; stock: number | null; error?: string }[] = [];
  for (const [route, list] of Array.from(groups.entries())) {
    const res = await wooPost<WooBatchResult>(route, {
      update: list.map((u) => ({ id: u.id, manage_stock: true, stock_quantity: Math.max(0, Math.round(u.stock)) })),
    });
    for (const r of res.update || []) {
      results.push(r.error ? { id: r.id, stock: null, error: r.error.message } : { id: r.id, stock: r.stock_quantity ?? 0 });
    }
  }
  const c = state.catalog;
  if (c) {
    const ok = new Map(results.filter((r) => !r.error).map((r) => [r.id, r.stock]));
    for (const p of c.products) {
      if (ok.has(p.id)) { p.stock = ok.get(p.id)!; p.manageStock = true; }
      for (const v of p.variations) {
        if (ok.has(v.id)) { v.stock = ok.get(v.id)!; v.manageStock = true; }
      }
    }
    writeSnapshot(c).catch(() => {});
  }
  return results;
}
