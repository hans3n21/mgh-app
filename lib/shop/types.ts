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

/** Worauf eine Bestellung wartet (nur in der App gespeichert). */
export interface WaitingNote {
  text: string;
  /** Seit wann (ISO). */
  since: string;
  by: string | null;
}

export interface PackOrderSummary {
  id: number;
  number: string;
  status: string;
  createdAt: string;
  name: string;
  city: string;
  country: string;
  itemCount: number; // Summe der Stueckzahlen
  shippingMethod: string;
  /** Alle Orte der Teile in Laufweg-Reihenfolge, z. B. ["Links", "Hinten", "Noch nicht einsortiert"]. */
  route: string[];
  waiting: WaitingNote | null;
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
  /**
   * Angaben zur Position aus der Bestellung: Variantenmerkmale (Farbe ...) und
   * freie Angaben des Kunden bzw. von uns (z. B. "Pickguard: 1:1 Kopie Tortoise").
   * highlight = keine Standard-Eigenschaft, also unbedingt lesen.
   */
  details: { label: string; value: string; highlight: boolean }[];
  stationId: string | null;
  stationName: string;
  categoryName: string | null;
  rank: number;
}

/** Lieferadresse in den Feldern von WooCommerce. */
export interface PackAddress {
  first_name: string;
  last_name: string;
  company: string;
  address_1: string;
  address_2: string;
  postcode: string;
  city: string;
  country: string;
}

export interface PackOrder {
  id: number;
  number: string;
  status: string;
  createdAt: string;
  /** Wann die Packliste aus dem Shop geholt wurde. */
  loadedAt: string;
  shipping: {
    name: string;
    company: string;
    lines: string[]; // Strasse, Zusatz, PLZ Ort, Land
    country: string;
  };
  /** Dieselbe Adresse zum Bearbeiten. */
  address: PackAddress;
  customerNote: string;
  shippingMethod: string;
  items: PackItem[];
  /** Bestellsumme laut Shop (inkl. Versand und MwSt.). paidAt null = noch nicht bezahlt. */
  payment: { total: number; shipping: number; currency: string; method: string; paidAt: string | null };
  waiting: WaitingNote | null;
  adminUrl: string;
}

// ---- DHL-Label (Shop-Zusatz wc-mgh/v1) ------------------------------------------

export interface LabelState {
  orderStatus: string;
  domestic: boolean;
  country: string;
  products: { id: string; name: string }[];
  /** Vorgabe: zuletzt gewaehlte oder Standard-Paketart des Plugins. */
  product: string;
  /** Vorgabe: gespeichertes oder vom Plugin berechnetes Gewicht (in weightUnit). */
  weight: number;
  weightUnit: string;
  label: { tracking: string; hasPdf: boolean } | null;
}

export interface LabelInfo extends Partial<LabelState> {
  /** false: Shop-Zusatz ist nicht eingebaut. */
  available: boolean;
  /** Gefundener Label-Drucker am Hauptrechner, sonst null. */
  printer: string | null;
  error?: string;
}

// ---- Bestellstatus -------------------------------------------------------------

export const ORDER_STATUS_LABEL: Record<string, string> = {
  processing: 'In Bearbeitung',
  'on-hold': 'In Wartestellung',
  pending: 'Zahlung ausstehend',
  completed: 'Abgeschlossen',
  cancelled: 'Storniert',
  refunded: 'Erstattet',
  failed: 'Fehlgeschlagen',
};
