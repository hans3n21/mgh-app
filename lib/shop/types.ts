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

// ---- Packliste ----------------------------------------------------------------

export interface PackOrderSummary {
  id: number;
  number: string;
  createdAt: string;
  name: string;
  city: string;
  country: string;
  itemCount: number; // Summe der Stueckzahlen
  shippingMethod: string;
  /** Erste und letzte Station der Packliste, z. B. ["Links", "Turm (Mitte)"]. */
  route: string[];
}

export interface PackItem {
  lineId: number;
  productId: number;
  variationId: number | null;
  quantity: number;
  name: string;
  sku: string;
  image: string | null;
  /** Aktueller Bestand im Shop (live geholt); null = wird nicht gefuehrt. */
  stock: number | null;
  /** Wohin eine Bestandsaenderung geschrieben wird. */
  stockTarget: { id: number; parentId: number | null } | null;
  /** Hat der Shop den Bestand fuer diese Position schon abgezogen? */
  reduced: boolean;
  stationId: string | null;
  stationName: string;
  categoryName: string | null;
  rank: number;
}

export interface PackOrder {
  id: number;
  number: string;
  status: string;
  createdAt: string;
  shipping: {
    name: string;
    company: string;
    lines: string[]; // Strasse, Zusatz, PLZ Ort, Land
    country: string;
  };
  customerNote: string;
  shippingMethod: string;
  items: PackItem[];
  adminUrl: string;
}
