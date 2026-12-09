// Shop-Bestellungen fuer die Packliste.
//
// Die Liste kommt immer live aus dem Shop (ein Aufruf, ~2 s). Packlisten werden
// im Speicher gehalten und nach dem Laden der Liste im Hintergrund vorbereitet:
// Hat sich eine Bestellung im Shop geaendert (date_modified), wird sie neu
// geholt. Fuer die Sortierung nach Laufweg reicht der Kategoriebaum aus dem
// Katalog-Zwischenspeicher.
//
// Datenschutz: Nichts davon wird geloggt; Kundendaten gehen nur an das Handy
// der angemeldeten Mitarbeitenden.
import { decodeEntities, getCatalog } from './catalog';
import { placeCategories, placeProduct, type Laufweg } from './laufweg';
import { loadLaufweg } from './laufweg-store';
import type { PackAddress, PackItem, PackOrder, PackOrderSummary, ShopCategory } from './types';
import { mapLimit, shopBaseUrl, wooGet, wooGetAll, wooPost, wooPut } from './woo-api';

/** Offene Bestellungen, in dieser Reihenfolge: zu packen, wartend, unbezahlt. */
export const PACK_STATUSES = ['processing', 'on-hold', 'pending'];

/** Packliste gilt so lange als aktuell (Bestand kann sich durch andere Bestellungen aendern). */
const DETAIL_MAX_AGE_MS = 10 * 60_000;

interface DetailEntry {
  modified: string;
  at: number;
  data: PackOrder;
}
const g = globalThis as unknown as { __mghPackCache?: Map<number, DetailEntry>; __mghPackWarm?: Promise<void> | null };
const detailCache = (g.__mghPackCache ??= new Map());

interface WooAddress {
  first_name: string; last_name: string; company: string;
  address_1: string; address_2: string; postcode: string; city: string; country: string;
}
interface WooMeta { key: string; value: unknown }
interface WooLineItem {
  id: number; name: string; product_id: number; variation_id: number; quantity: number;
  sku: string; image?: { src?: string }; meta_data: WooMeta[];
}
interface WooOrder {
  id: number; number: string; status: string; date_created: string; date_modified: string;
  billing: WooAddress; shipping: WooAddress; customer_note: string;
  shipping_lines: { method_title: string }[]; line_items: WooLineItem[];
}

const ORDER_FIELDS = 'id,number,status,date_created,date_modified,billing,shipping,customer_note,shipping_lines,line_items';

function hasAddress(a?: WooAddress) {
  return !!a && !!(a.address_1 || a.city);
}

function personName(a: WooAddress) {
  return [a.first_name, a.last_name].filter(Boolean).join(' ').trim();
}

const COUNTRY: Record<string, string> = { DE: 'Deutschland', AT: 'Österreich', CH: 'Schweiz', NL: 'Niederlande', BE: 'Belgien', FR: 'Frankreich', IT: 'Italien', ES: 'Spanien', GB: 'Großbritannien', US: 'USA', DK: 'Dänemark', SE: 'Schweden', PL: 'Polen', CZ: 'Tschechien', LU: 'Luxemburg' };

interface Placer {
  laufweg: Laufweg;
  placed: ReturnType<typeof placeCategories>;
  catNames: Map<number, string>;
  productCats: Map<number, number[]>;
}

async function makePlacer(): Promise<Placer> {
  const [laufweg, { catalog }] = await Promise.all([loadLaufweg(), getCatalog()]);
  const categories: ShopCategory[] = catalog.categories;
  return {
    laufweg,
    placed: placeCategories(laufweg, categories),
    catNames: new Map(categories.map((c) => [c.id, c.name])),
    productCats: new Map(catalog.products.map((p) => [p.id, p.categoryIds])),
  };
}

function place(placer: Placer, productId: number, categoryIds?: number[]) {
  const cats = categoryIds ?? placer.productCats.get(productId) ?? [];
  return placeProduct(placer.laufweg, placer.placed, productId, cats);
}

export async function listOpenOrders(): Promise<PackOrderSummary[]> {
  const [orders, placer] = await Promise.all([
    wooGetAll<WooOrder>('/orders', { status: PACK_STATUSES.join(','), orderby: 'date', order: 'asc', _fields: ORDER_FIELDS }),
    makePlacer(),
  ]);
  // Veraltete Packlisten verwerfen und fehlende im Hintergrund vorbereiten.
  for (const o of orders) {
    const hit = detailCache.get(o.id);
    if (hit && hit.modified !== o.date_modified) detailCache.delete(o.id);
  }
  warmDetails(orders.map((o) => o.id));

  const rankOf = (st: string) => (PACK_STATUSES.indexOf(st) + PACK_STATUSES.length + 1) % (PACK_STATUSES.length + 1);
  const sorted = [...orders].sort((a, b) => rankOf(a.status) - rankOf(b.status) || a.date_created.localeCompare(b.date_created));
  return sorted.map((o) => {
    const addr = hasAddress(o.shipping) ? o.shipping : o.billing;
    const placements = o.line_items
      .filter((li) => li.product_id)
      .map((li) => place(placer, li.product_id))
      .sort((a, b) => a.rank - b.rank);
    const route = placements.length
      ? Array.from(new Set([placements[0].stationName, placements[placements.length - 1].stationName]))
      : [];
    return {
      id: o.id,
      number: o.number,
      status: o.status,
      createdAt: o.date_created,
      name: personName(addr) || addr.company || personName(o.billing),
      city: addr.city,
      country: addr.country,
      itemCount: o.line_items.reduce((a, li) => a + li.quantity, 0),
      shippingMethod: o.shipping_lines?.[0]?.method_title || '',
      route,
    };
  });
}

interface WooStockInfo {
  id: number; stock_quantity: number | null; manage_stock: boolean | 'parent'; categories?: { id: number }[];
}

function warmDetails(ids: number[]) {
  if (g.__mghPackWarm) return;
  const missing = ids.filter((id) => !detailCache.has(id));
  if (!missing.length) return;
  g.__mghPackWarm = mapLimit(missing, 2, (id) => getPackOrder(id).catch(() => null))
    .then(() => undefined)
    .finally(() => {
      g.__mghPackWarm = null;
    });
}

/** Packliste aus dem Speicher (wenn aktuell) oder frisch aus dem Shop. */
export async function getPackOrder(id: number, opts: { fresh?: boolean } = {}): Promise<PackOrder> {
  const hit = detailCache.get(id);
  if (hit && !opts.fresh && Date.now() - hit.at < DETAIL_MAX_AGE_MS) return hit.data;
  const { data, modified } = await fetchPackOrder(id);
  detailCache.set(id, { data, modified, at: Date.now() });
  return data;
}

/** Packliste neu holen lassen (z. B. nachdem ein Label den Status geaendert hat). */
export function forgetPackOrder(id: number) {
  detailCache.delete(id);
}

/** Gespeicherte Bestaende in den zwischengespeicherten Packlisten nachtragen. */
export function patchCachedStock(updates: { id: number; stock: number | null }[]) {
  const byId = new Map(updates.map((u) => [u.id, u.stock]));
  detailCache.forEach((entry) => {
    for (const item of entry.data.items) {
      if (item.stockTarget && byId.has(item.stockTarget.id)) item.stock = byId.get(item.stockTarget.id) ?? null;
    }
  });
}

async function fetchPackOrder(id: number): Promise<{ data: PackOrder; modified: string }> {
  const [o, placer] = await Promise.all([wooGet<WooOrder>(`/orders/${id}`, { _fields: ORDER_FIELDS }), makePlacer()]);

  // Bestand und Kategorien live holen: Hauptprodukte in einem Aufruf,
  // Varianten je Hauptprodukt.
  const productIds = Array.from(new Set(o.line_items.map((li) => li.product_id).filter(Boolean)));
  const varsByParent = new Map<number, number[]>();
  for (const li of o.line_items) {
    if (li.variation_id) varsByParent.set(li.product_id, [...(varsByParent.get(li.product_id) || []), li.variation_id]);
  }
  // Hauptprodukte und Varianten gleichzeitig holen.
  const [products, variationLists] = await Promise.all([
    productIds.length
      ? wooGet<WooStockInfo[]>('/products', {
          include: productIds.join(','), per_page: 100, status: 'any', _fields: 'id,stock_quantity,manage_stock,categories',
        })
      : Promise.resolve([] as WooStockInfo[]),
    mapLimit(Array.from(varsByParent.entries()), 4, ([pid, vids]) =>
      wooGet<WooStockInfo[]>(`/products/${pid}/variations`, { include: vids.join(','), per_page: 100, _fields: 'id,stock_quantity,manage_stock' }),
    ),
  ]);
  const byProduct = new Map(products.map((p) => [p.id, p]));
  const byVariation = new Map(variationLists.flat().map((v) => [v.id, v]));

  const items: PackItem[] = o.line_items.map((li) => {
    const parent = byProduct.get(li.product_id);
    const variation = li.variation_id ? byVariation.get(li.variation_id) : undefined;
    let stock: number | null = null;
    let stockTarget: PackItem['stockTarget'] = null;
    if (variation && variation.manage_stock === true) {
      stock = variation.stock_quantity ?? 0;
      stockTarget = { id: variation.id, parentId: li.product_id };
    } else if (parent) {
      stock = parent.manage_stock === true ? parent.stock_quantity ?? 0 : null;
      stockTarget = variation && variation.manage_stock !== 'parent' && !parent.manage_stock
        ? { id: variation.id, parentId: li.product_id } // Variante ohne Bestand: eigener Bestand beim ersten Setzen
        : { id: parent.id, parentId: null };
    }
    const p = li.product_id ? place(placer, li.product_id, parent?.categories?.map((c) => c.id)) : null;
    const reducedMeta = li.meta_data.find((m) => m.key === '_reduced_stock');
    return {
      lineId: li.id,
      productId: li.product_id,
      variationId: li.variation_id || null,
      quantity: li.quantity,
      name: decodeEntities(li.name),
      sku: li.sku || '',
      image: li.image?.src || null,
      stock,
      stockTarget,
      reduced: !!reducedMeta && Number(reducedMeta.value) > 0,
      stationId: p?.stationId ?? null,
      stationName: p ? p.stationName : 'Ohne Produkt im Shop',
      categoryName: p?.viaCategoryId ? placer.catNames.get(p.viaCategoryId) ?? null : null,
      rank: p ? p.rank : Number.MAX_SAFE_INTEGER,
    };
  });
  items.sort((a, b) => a.rank - b.rank || a.sku.localeCompare(b.sku, 'de', { numeric: true }) || a.name.localeCompare(b.name, 'de'));

  const addr = hasAddress(o.shipping) ? o.shipping : o.billing;
  const lines = [
    addr.address_1,
    addr.address_2,
    [addr.postcode, addr.city].filter(Boolean).join(' '),
    addr.country && addr.country !== 'DE' ? COUNTRY[addr.country] || addr.country : '',
  ].filter(Boolean);

  const data: PackOrder = {
    id: o.id,
    number: o.number,
    status: o.status,
    createdAt: o.date_created,
    loadedAt: new Date().toISOString(),
    shipping: { name: personName(addr), company: addr.company || '', lines, country: addr.country },
    address: {
      first_name: addr.first_name || '',
      last_name: addr.last_name || '',
      company: addr.company || '',
      address_1: addr.address_1 || '',
      address_2: addr.address_2 || '',
      postcode: addr.postcode || '',
      city: addr.city || '',
      country: addr.country || '',
    },
    customerNote: o.customer_note || '',
    shippingMethod: o.shipping_lines?.[0]?.method_title || '',
    items,
    adminUrl: `${shopBaseUrl()}/wp-admin/post.php?post=${o.id}&action=edit`,
  };
  return { data, modified: o.date_modified };
}

/**
 * Lieferadresse im Shop korrigieren (z. B. Strasse ausgeschrieben). Schreibt
 * immer die Lieferadresse (auch wenn bisher nur die Rechnungsadresse gefuellt
 * war) und vermerkt die Aenderung als interne Notiz an der Bestellung.
 */
export async function updateShippingAddress(id: number, address: PackAddress): Promise<PackOrder> {
  await wooPut(`/orders/${id}`, { shipping: address });
  await wooPost(`/orders/${id}/notes`, {
    note: 'Lieferadresse in der Lager-App (MGH App) korrigiert.',
    customer_note: false,
  }).catch(() => null);
  return getPackOrder(id, { fresh: true });
}
