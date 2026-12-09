import { describe, expect, it } from 'vitest';
import {
  defaultLaufweg,
  moveItem,
  moveStation,
  normalizeLaufweg,
  placeCategories,
  placeProduct,
  putCategory,
  setProductStation,
  unsortedTopCategories,
  type Laufweg,
} from '../laufweg';
import type { ShopCategory } from '../types';

const cats: ShopCategory[] = [
  { id: 1, name: 'Pickups', parent: 0, count: 10 },
  { id: 2, name: 'Schrauben & Pins', parent: 0, count: 10 },
  { id: 21, name: 'Pickupschrauben', parent: 2, count: 5 },
  { id: 22, name: 'Gurtpins', parent: 2, count: 5 },
  { id: 221, name: 'Strap-Locks', parent: 22, count: 2 },
  { id: 3, name: '7-String / Parts', parent: 0, count: 4 },
  { id: 4, name: 'Werkstatt', parent: 0, count: 3 },
];

function base(): Laufweg {
  let lw = defaultLaufweg();
  lw = putCategory(lw, 1, 'links');
  lw = putCategory(lw, 2, 'turm');
  lw = putCategory(lw, 3, 'kein-ort');
  return lw;
}

describe('Laufweg', () => {
  it('Unterkategorien liegen bei ihrer Hauptkategorie, auch zwei Ebenen tief', () => {
    const placed = placeCategories(base(), cats);
    expect(placed.get(22)?.stationId).toBe('turm');
    expect(placed.get(221)?.stationId).toBe('turm');
    expect(placed.get(221)?.viaCategoryId).toBe(2);
  });

  it('ausgelagerte Unterkategorie liegt an ihrem eigenen Ort', () => {
    const lw = putCategory(base(), 21, 'links');
    const placed = placeCategories(lw, cats);
    expect(placed.get(21)?.stationId).toBe('links');
    expect(placed.get(22)?.stationId).toBe('turm');
    // Pickupschrauben stehen hinter den Pickups (ans Ende von "Links" gelegt)
    expect(placed.get(21)!.rank).toBeGreaterThan(placed.get(1)!.rank);
  });

  it('nicht einsortierte Kategorien kommen ans Ende', () => {
    const placed = placeCategories(base(), cats);
    expect(placed.get(4)?.stationId).toBeNull();
    expect(unsortedTopCategories(base(), cats).map((c) => c.id)).toEqual([4]);
  });

  it('Produkt in mehreren Kategorien: die fruehere im Laufweg gewinnt, Sammelkategorien zaehlen nicht', () => {
    const lw = base();
    const placed = placeCategories(lw, cats);
    expect(placeProduct(lw, placed, 99, [3, 22, 1]).stationId).toBe('links');
    expect(placeProduct(lw, placed, 99, [3, 22]).stationId).toBe('turm');
    // nur Sammelkategorie: dann eben dort
    expect(placeProduct(lw, placed, 99, [3]).stationId).toBe('kein-ort');
  });

  it('"Liegt woanders" schlaegt die Kategorie', () => {
    const lw = setProductStation(base(), 99, 'rechts');
    const placed = placeCategories(lw, cats);
    const p = placeProduct(lw, placed, 99, [1]);
    expect(p.stationId).toBe('rechts');
    expect(setProductStation(lw, 99, null).products['99']).toBeUndefined();
  });

  it('Station samt Kategorien verschieben', () => {
    const lw = moveStation(base(), 'turm', -1);
    const ids = lw.items.map((i) => (i.t === 's' ? i.id : i.id));
    expect(ids.indexOf('turm')).toBeLessThan(ids.indexOf('rechts'));
    expect(ids[ids.indexOf('turm') + 1]).toBe(2);
  });

  it('Ziehen haelt die erste Zeile als Station und normalize raeumt auf', () => {
    const lw = moveItem(base(), 1, 0);
    expect(lw.items[0].t).toBe('s');
    const messy: Laufweg = { v: 1, items: [{ t: 'c', id: 1 }, ...base().items, { t: 'c', id: 1 }, { t: 'c', id: 555 }], products: { 5: 'gibtsnicht' } };
    const clean = normalizeLaufweg(messy, cats);
    expect(clean.items[0].t).toBe('s');
    expect(clean.items.filter((i) => i.t === 'c' && i.id === 1)).toHaveLength(1);
    expect(clean.items.some((i) => i.t === 'c' && i.id === 555)).toBe(false);
    expect(clean.products).toEqual({});
  });
});
