// Shop-Bestellungen fuer die Packliste.
//
// Bestellungen werden immer live aus dem Shop geholt (es sind nur wenige und sie
// muessen aktuell sein), ebenso der Bestand der bestellten Teile. Fuer die
// Sortierung nach Laufweg reicht der Kategoriebaum aus dem Katalog-Zwischenspeicher.
//
// Datenschutz: Nichts davon wird geloggt; Kundendaten gehen nur an das Handy
// der angemeldeten Mitarbeitenden.
import { decodeEntities, getCatalog } from './catalog';
import { placeCategories, placeProduct, type Laufweg } from './laufweg';
import { loadLaufweg } from './laufweg-store';
import type { PackItem, PackOrder, PackOrderSummary, ShopCategory } from './types';
import { mapLimit, shopBaseUrl, wooGet, wooGetAll } from './woo-api';

/** Bezahlt und noch nicht verschickt. */
export const PACK_STATUSES = ['processing'];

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
  id: number; number: string; status: string; date_created: string;
  billing: WooAddress; shipping: WooAddress; customer_note: string;
  shipping_lines: { method_title: string }[]; line_items: WooLineItem[];
}

const ORDER_FIELDS = 'id,number,status,date_created,billing,shipping,customer_note,shipping_lines,line_items';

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
  return orders.map((o) => {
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

export async function getPackOrder(id: number): Promise<PackOrder> {
  const [o, placer] = await Promise.all([wooGet<WooOrder>(`/orders/${id}`, { _fields: ORDER_FIELDS }), makePlacer()]);

  // Bestand und Kategorien live holen: Hauptprodukte in einem Aufruf,
  // Varianten je Hauptprodukt.
  const productIds = Array.from(new Set(o.line_items.map((li) => li.product_id).filter(Boolean)));
  const products = productIds.length
    ? await wooGet<WooStockInfo[]>('/products', {
        include: productIds.join(','), per_page: 100, status: 'any', _fields: 'id,stock_quantity,manage_stock,categories',
      })
    : [];
  const byProduct = new Map(products.map((p) => [p.id, p]));
  const varsByParent = new Map<number, number[]>();
  for (const li of o.line_items) {
    if (li.variation_id) varsByParent.set(li.product_id, [...(varsByParent.get(li.product_id) || []), li.variation_id]);
  }
  const variationLists = await mapLimit(Array.from(varsByParent.entries()), 4, ([pid, vids]) =>
    wooGet<WooStockInfo[]>(`/products/${pid}/variations`, { include: vids.join(','), per_page: 100, _fields: 'id,stock_quantity,manage_stock' }),
  );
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

  return {
    id: o.id,
    number: o.number,
    status: o.status,
    createdAt: o.date_created,
    shipping: { name: personName(addr), company: addr.company || '', lines, country: addr.country },
    customerNote: o.customer_note || '',
    shippingMethod: o.shipping_lines?.[0]?.method_title || '',
    items,
    adminUrl: `${shopBaseUrl()}/wp-admin/post.php?post=${o.id}&action=edit`,
  };
}
