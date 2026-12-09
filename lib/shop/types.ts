// Gemeinsame Typen fuer Lager/Versand (Server und Client).

export interface ShopCategory {
  id: number;
  name: string;
  parent: number; // 0 = Hauptkategorie
  count: number;
}

/** Bestand: `null`, wenn der Shop fuer diesen Artikel keinen Bestand fuehrt. */
export interface ShopVariation {
  id: number;
  sku: string;
  label: string; // z. B. "Schwarz" oder "Schwarz · 3-lagig"
  price: number | null;
  stock: number | null;
  /** true = eigener Bestand, 'parent' = Bestand haengt am Hauptprodukt. */
  manageStock: boolean | 'parent';
  stockStatus: string;
  image: string | null;
}

export interface ShopProduct {
  id: number;
  name: string;
  sku: string;
  type: string; // simple | variable | ...
  status: string; // publish | draft | private | pending
  price: number | null;
  stock: number | null;
  manageStock: boolean;
  stockStatus: string;
  categoryIds: number[];
  image: string | null;
  variations: ShopVariation[];
}

export interface ShopCatalog {
  syncedAt: string | null;
  categories: ShopCategory[];
  products: ShopProduct[];
}
