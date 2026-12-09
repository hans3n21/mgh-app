import { prisma } from './prisma';
import { isMultiline, isCheckboxField, labelForSpecKey } from './customer-datasheet';
import {
  SPEC_PRESETS,
  CHECKBOX_DETAIL_FIELDS,
  DETAIL_FIELD_BY_CHECKBOX,
  isCheckedSpecValue,
  type OrderType as PresetOrderType,
} from './order-presets';

// Raten-Modi (Anzahlung/Restzahlung) wurden bewusst entfernt: Rechnungen gehen
// nur noch über den vollen Endbetrag in den Shop. Der interne Zahlungsstand
// (Angezahlt/Bezahlt) lebt unabhängig davon am Auftrag.
interface CreateWooOptions {
  amountCents?: number; // optional, falls angegeben wird dieser Betrag verwendet
  customLabel?: string; // optionaler Zusatz für Fee-Namen (z.B. Extrakosten-Grund)
}

// Ab 500,00 EUR brutto nur noch Ueberweisung. Muss mit dem Schwellwert im
// Shop-Snippet (woocommerce_available_payment_gateways) uebereinstimmen.
export const BANK_TRANSFER_ONLY_FROM_CENTS = 50000;

function sanitizeEnv(v?: string | null): string | undefined {
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim().replace(/^['"]|['"]$/g, '');
  return trimmed;
}

function basicAuthHeader(): string {
  const key = sanitizeEnv(process.env.WC_CONSUMER_KEY);
  const secret = sanitizeEnv(process.env.WC_CONSUMER_SECRET);
  if (!key || !secret) {
    throw new Error('WC_CONSUMER_KEY/SECRET fehlen');
  }
  const token = Buffer.from(`${key}:${secret}`).toString('base64');
  return `Basic ${token}`;
}

// Baut den Inhalt einer Shop-Bestellung aus dem aktuellen Auftragsstand.
// Anlegen und Aktualisieren nutzen denselben Aufbau, damit eine aktualisierte
// Bestellung genau so aussieht wie eine frisch angelegte.
async function buildWooPayload(orderId: string, options: CreateWooOptions) {
  const orderRaw = await prisma.order.findUnique({
    where: { id: orderId },
    include: { customer: true, specs: true, items: true },
  });
  if (!orderRaw) throw new Error('Order nicht gefunden');
  const order = orderRaw; // Type narrowing

  const [firstName, ...rest] = (order.customer?.name || '').split(' ');
  const lastName = rest.join(' ');
  const addressLine1 = (order.customer as any)?.addressLine1 || '';
  const postalCode   = (order.customer as any)?.postalCode || '';
  const city         = (order.customer as any)?.city || '';
  const country      = (order.customer as any)?.country || 'DE';

  const typeLabel: Record<string, string> = {
    GUITAR: 'Gitarrenbau', BODY: 'Body', NECK: 'Hals', REPAIR: 'Reparatur', PICKGUARD: 'Pickguard', PICKUPS: 'Tonabnehmer', ENGRAVING: 'Gravur', FINISH_ONLY: 'Oberfläche',
  };

  function primaryModelForType(): string | null {
    const kv: Record<string, string> = Object.fromEntries(order.specs.map(s => [s.key, s.value]));
    switch (order.type) {
      case 'GUITAR':
      case 'BODY':
        return kv['body_shape'] || null;
      case 'NECK':
        return kv['headstock_type'] || null;
      case 'PICKGUARD':
        return kv['pg_model'] || null;
      default:
        return null;
    }
  }

  function secondaryDetailForType(): string | null {
    const kv: Record<string, string> = Object.fromEntries(order.specs.map(s => [s.key, s.value]));
    if (order.type === 'PICKGUARD') {
      return kv['pg_material'] || null;
    }
    return null;
  }

  // Freitext-Felder wie "Notizen" (z.B. pg_notes: "1:1 Kopie") stecken sonst
  // nirgends im Woo-Auftrag -- weder im Produktnamen noch in meta_data.
  // Detailangaben hinter einer Checkbox laufen ueber checkboxSummary(), sonst
  // staende "Abschirmung: Ja" und "Abschirmung (Details): ..." doppelt drin.
  function noteFieldsForOrder(): string[] {
    const kv: Record<string, string> = Object.fromEntries(order.specs.map(s => [s.key, s.value]));
    return order.specs
      .filter(s => isMultiline(s.key) && s.value && s.value.trim())
      .filter(s => {
        const controller = CHECKBOX_DETAIL_FIELDS[s.key];
        return !controller || !isCheckedSpecValue(kv[controller]);
      })
      .map(s => `${labelForSpecKey(s.key)}: ${s.value.trim()}`);
  }

  // Angehakte Ja/Nein-Felder (Abschirmung, Fraesung hinzufuegen/weglassen,
  // Custom Finish, Batteriefach ...) sind Arbeitsauftraege und gehoeren in den
  // Woo-Auftrag. Steht eine Detailangabe dahinter, ersetzt sie das blosse "Ja".
  function checkboxSummary(): string[] {
    const kv: Record<string, string> = Object.fromEntries(order.specs.map(s => [s.key, s.value]));
    const preset = SPEC_PRESETS[order.type as PresetOrderType];
    const keys = preset ? Object.values(preset.fields).flat() : Object.keys(kv);
    const seen = new Set<string>();
    const out: string[] = [];
    for (const key of keys) {
      if (seen.has(key)) continue;
      seen.add(key);
      if (!isCheckboxField(key) || !isCheckedSpecValue(kv[key])) continue;
      const detail = (kv[DETAIL_FIELD_BY_CHECKBOX[key] || ''] || '').trim();
      out.push(`${labelForSpecKey(key)}: ${detail || 'Ja'}`);
    }
    return out;
  }

  // Pflichtfelder je Auftragstyp (dieselbe Liste, die auch die
  // Datenblatt-Validierung nutzt) sind die "wichtigsten Infos" -- bisher hatten
  // nur Gitarre/Body/Hals/Pickguard ueberhaupt ein Kernfeld im Woo-Auftrag,
  // Reparatur/Tonabnehmer/Gravur/Oberflaeche gar keins.
  function requiredFieldSummary(): string[] {
    const required = SPEC_PRESETS[order.type as PresetOrderType]?.required;
    if (!required) return [];
    const kv: Record<string, string> = Object.fromEntries(order.specs.map(s => [s.key, s.value]));
    const keys = Object.values(required).flat();
    return keys
      .filter(k => kv[k] && kv[k].trim())
      .map(k => `${labelForSpecKey(k)}: ${kv[k].trim()}`);
  }

  const label = typeLabel[order.type] || order.type;
  const model = primaryModelForType();
  const secondary = secondaryDetailForType();
  const orderNotes = noteFieldsForOrder();
  const coreFields = requiredFieldSummary();
  const checkboxFields = checkboxSummary();

  // Betrag ermitteln (Basis = Endbetrag in Cent)
  let baseCents: number | undefined = options.amountCents ?? undefined;
  if (baseCents == null) {
    // Fallback: Summe aus Items (total angenommen in Euro) → Cent
    const sumEuro = (order.items || []).reduce((s, it) => s + (Number(it.total) || 0), 0);
    baseCents = Math.round(sumEuro * 100);
  }

  const totalCents = baseCents ?? 0; // Brutto-Endbetrag

  // Ab diesem Bruttobetrag (inkl. Versand) nur noch Ueberweisung -- die
  // PayPal-Gebuehren fressen bei grossen Auftraegen zu viel weg.
  // Das gesetzte payment_method wirkt auf der "Fuer Bestellung bezahlen"-Seite
  // wie eine Vorgabe: der Kunde bekommt dann NUR diese Zahlart angeboten.
  // Leer gelassen sieht er alle aktiven Zahlarten und waehlt selbst.
  // Am 2026-08-25 mit den Testbestellungen 30401 (leer) / 30402 ('bacs')
  // im Live-Shop geprueft -- Details in docs/shop-zahlarten-ab-500-euro.md.
  const shippingCents = order.shippingCents ?? 0;
  const shippingApplies = shippingCents > 0 && !options.customLabel;
  const grossTotalCents = totalCents + (shippingApplies ? shippingCents : 0);
  const bankTransferOnly = grossTotalCents >= BANK_TRANSFER_ONLY_FROM_CENTS;

  const composedName = `Werkstattauftrag · ${label}${model ? ' – ' + model : ''}${secondary ? ' · ' + secondary : ''}${options.customLabel ? ' · ' + options.customLabel : ''} · ${order.id}`;

  const payload: any = {
    created_via: 'MGH-App',
    // Unter dem Schwellwert bewusst leer ("n. v." im Backend): der Kunde waehlt
    // beim Bezahlen selbst, und ein vorbelegtes "Bankueberweisung" waere nur
    // eine Falschanzeige, bis er zahlt.
    payment_method: bankTransferOnly ? 'bacs' : '',
    payment_method_title: bankTransferOnly ? 'Direkte Banküberweisung' : '',
    set_paid: false,
    status: 'pending',
    customer_note: [
      `Interne Auftrags-ID: ${order.id} (${order.title})`,
      ...coreFields,
      ...checkboxFields,
      ...orderNotes,
    ].filter(Boolean).join('\n'),
    billing: {
      first_name: firstName || order.customer?.name || 'Kunde',
      last_name: lastName || '',
      email: order.customer?.email || '',
      phone: order.customer?.phone || '',
      address_1: addressLine1,
      city,
      postcode: postalCode,
      country,
    },
    shipping: {
      first_name: firstName || order.customer?.name || 'Kunde',
      last_name: lastName || '',
      address_1: addressLine1,
      city,
      postcode: postalCode,
      country,
    },
    meta_data: [
      { key: 'internal_order_id', value: order.id },
      // Hauptbestellung oder Extrakosten: nur die Hauptbestellung wird beim
      // Aktualisieren ueberschrieben bzw. nach einem Fehler wiedergefunden.
      { key: 'mgh_order_kind', value: options.customLabel ? 'extra' : 'main' },
      { key: '_wc_order_attribution_source_type', value: 'utm' },
      { key: '_wc_order_attribution_utm_source', value: 'MGH-App' },
      { key: '_wc_order_attribution_utm_medium', value: 'internal-app' },
      { key: '_wc_order_attribution_utm_campaign', value: 'workshop-order' },
      { key: '_wc_order_attribution_session_entry', value: 'MGH-App' },
    ],
  };

  const productIdEnv = sanitizeEnv(process.env.WC_PRODUCT_ID_WORKORDER);

  // Baue Positionsdaten: bevorzugt line_items mit Produkt, sonst fee_lines.
  // App-Betraege sind Endpreise inkl. MwSt.; WooCommerce erwartet hier Netto + Steuer.
  const bodyPayload: any = { ...payload };
  const grossToNetSetting = sanitizeEnv(process.env.WC_FORCE_GROSS_TO_NET);
  const forceGrossToNet = grossToNetSetting !== 'false';
  const vatRate = (() => {
    const s = sanitizeEnv(process.env.WC_VAT_RATE);
    const n = s ? parseFloat(s) : 0.19;
    return isNaN(n) ? 0.19 : n;
  })();
  const formatCents = (cents: number) => (cents / 100).toFixed(2);

  let netCents = totalCents;
  let taxCents = 0;
  if (forceGrossToNet) {
    netCents = Math.round(totalCents / (1 + vatRate));
    taxCents = totalCents - netCents;
  }

  bodyPayload.fee_lines = [{
    name: composedName,
    total: formatCents(forceGrossToNet ? netCents : totalCents),
    ...(forceGrossToNet ? { total_tax: formatCents(taxCents) } : {}),
  }];

  if (productIdEnv && totalCents != null) {
    const productId = parseInt(productIdEnv, 10);
    if (!isNaN(productId)) {
      delete bodyPayload.fee_lines;
      bodyPayload.line_items = [{
        product_id: productId,
        quantity: 1,
        name: composedName,
        subtotal: formatCents(forceGrossToNet ? netCents : totalCents),
        total: formatCents(forceGrossToNet ? netCents : totalCents),
        ...(forceGrossToNet ? {
          subtotal_tax: formatCents(taxCents),
          total_tax: formatCents(taxCents),
        } : {}),
      }];
    }
  }

  // Versand als eigene Versandposition. Am Auftrag gepflegt (Order.shippingCents),
  // kommt OBENDRAUF auf den Endbetrag. Nicht bei Extra-Bestellungen (customLabel).
  if (shippingApplies) {
    let shippingNetCents = shippingCents;
    let shippingTaxCents = 0;
    if (forceGrossToNet) {
      shippingNetCents = Math.round(shippingCents / (1 + vatRate));
      shippingTaxCents = shippingCents - shippingNetCents;
    }
    bodyPayload.shipping_lines = [{
      method_id: 'flat_rate',
      method_title: 'Versand',
      total: formatCents(shippingNetCents),
      ...(forceGrossToNet ? { total_tax: formatCents(shippingTaxCents) } : {}),
    }];
  }

  return { body: bodyPayload, grossTotalCents };
}

function wooBase(): string {
  const base = sanitizeEnv(process.env.WC_BASE_URL);
  if (!base) throw new Error('WC_BASE_URL fehlt');
  return `${base.replace(/\/$/, '')}/wp-json/wc/v3`;
}

// Anfrage an die Shop-API. Nur wenn der Shop die Anmeldung per Header
// ABLEHNT (401/403), wird dieselbe Anfrage mit der Anmeldung in der Adresse
// wiederholt -- dann hat der Shop nachweislich nichts angelegt.
// Frueher wurde bei JEDEM Fehler ein zweites Mal angelegt. Hatte der Shop die
// Bestellung schon gespeichert und erst danach gestockt (Bestell-Mail,
// Zeitueberschreitung beim Hoster), entstand so eine zweite Bestellung
// (ORD-2026-084: Shop #31325 und #31326 am 08.12.2026).
async function wooRequest(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<Response> {
  const key = sanitizeEnv(process.env.WC_CONSUMER_KEY);
  const secret = sanitizeEnv(process.env.WC_CONSUMER_SECRET);
  if (!key || !secret) throw new Error('WC_CONSUMER_KEY/SECRET fehlen');
  const url = `${wooBase()}${path}`;
  const init: RequestInit = {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };

  const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: basicAuthHeader() } });
  if (res.status !== 401 && res.status !== 403) return res;

  const fallbackUrl = new URL(url);
  fallbackUrl.searchParams.set('consumer_key', key);
  fallbackUrl.searchParams.set('consumer_secret', secret);
  return fetch(fallbackUrl.toString(), init);
}

async function failText(res: Response): Promise<string> {
  const t = await res.text().catch(() => '');
  return `${res.status} ${t.slice(0, 500)}`;
}

type WooMeta = { key: string; value: unknown };
type WooItem = { id: number; name?: string };
export interface WooOrderSnapshot {
  id: number;
  status: string;
  total: string;
  date_created: string;
  created_via?: string;
  meta_data?: WooMeta[];
  line_items?: WooItem[];
  fee_lines?: WooItem[];
  shipping_lines?: WooItem[];
}

/** Bestellung aus dem Shop lesen; null, wenn es sie nicht (mehr) gibt. */
export async function getWooOrder(wooOrderId: string): Promise<WooOrderSnapshot | null> {
  const res = await wooRequest('GET', `/orders/${encodeURIComponent(wooOrderId)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Shop-Bestellung #${wooOrderId} nicht lesbar: ${await failText(res)}`);
  return res.json();
}

// Noch nicht bezahlt: darf mit dem aktuellen Auftragsstand ueberschrieben
// werden. "on-hold" = Kunde hat Ueberweisung gewaehlt, Geld noch nicht da.
export const WOO_UPDATABLE_STATUSES = ['pending', 'failed', 'on-hold'];
// Erledigt ohne Zahlung: eine neue Bestellung ist dann kein Duplikat.
export const WOO_CLOSED_STATUSES = ['cancelled', 'refunded', 'trash'];

function isMainOrderFor(o: WooOrderSnapshot, orderId: string): boolean {
  const meta = (k: string) => o.meta_data?.find((m) => m.key === k)?.value;
  if (meta('internal_order_id') !== orderId) return false;
  const kind = meta('mgh_order_kind');
  if (kind) return kind === 'main';
  // Bestellungen vor 12/2026 tragen die Art noch nicht: Extrakosten erkennt
  // man dort am Namen.
  const name = o.line_items?.[0]?.name || o.fee_lines?.[0]?.name || '';
  return !name.includes(' · Extra: ');
}

// Nach einem Fehler beim Anlegen nachsehen, ob der Shop die Bestellung nicht
// doch gespeichert hat -- sonst legt der naechste Klick eine zweite an.
async function findRecentMainOrder(orderId: string, since: Date, excludeId?: string): Promise<WooOrderSnapshot | null> {
  // Puffer fuer abweichende Uhren zwischen Werkstattrechner und Shop-Server.
  const after = new Date(since.getTime() - 10 * 60_000).toISOString().slice(0, 19);
  const res = await wooRequest('GET', `/orders?after=${encodeURIComponent(after)}&per_page=50&orderby=date&order=desc`);
  if (!res.ok) return null;
  const list: WooOrderSnapshot[] = await res.json();
  return list.find((o) =>
    o.created_via === 'MGH-App' &&
    String(o.id) !== excludeId &&
    !WOO_CLOSED_STATUSES.includes(o.status) &&
    isMainOrderFor(o, orderId),
  ) ?? null;
}

export async function createWooOrderForInternal(
  orderId: string,
  options: CreateWooOptions = {},
  // Die stornierte Bestellung, die gerade ersetzt wird, ist kein Fund.
  replacesWooOrderId?: string,
): Promise<{ wooOrderId: string; recovered?: boolean }> {
  const { body } = await buildWooPayload(orderId, options);
  const startedAt = new Date();

  let failure: string;
  try {
    const res = await wooRequest('POST', '/orders', body);
    if (res.ok) {
      const data = await res.json();
      return { wooOrderId: String(data.id) };
    }
    failure = await failText(res);
  } catch (e) {
    failure = e instanceof Error ? e.message : String(e);
  }

  // Extrakosten duerfen mehrfach existieren -- dort gibt es nichts
  // wiederzufinden, was eindeutig zu diesem Klick gehoert.
  if (!options.customLabel) {
    const found = await findRecentMainOrder(orderId, startedAt, replacesWooOrderId).catch(() => null);
    if (found) return { wooOrderId: String(found.id), recovered: true };
  }
  throw new Error(`WooCommerce Order failed: ${failure}`);
}

/**
 * Bestehende Shop-Bestellung mit dem aktuellen Auftragsstand ueberschreiben:
 * Betrag, Bezeichnung, Hinweise, Adresse, Versand, Zahlart. Nummer und
 * Bezahl-Link bleiben gleich. Der Aufrufer prueft vorher den Status.
 */
export async function updateWooOrderForInternal(
  orderId: string,
  existing: WooOrderSnapshot,
  options: CreateWooOptions = {},
): Promise<{ wooOrderId: string; total: string }> {
  const { body } = await buildWooPayload(orderId, options);

  // Beim Anlegen gesetzte Felder, die beim Aktualisieren nichts aendern sollen.
  delete body.created_via;
  delete body.set_paid;
  delete body.status;
  body.meta_data = (body.meta_data as WooMeta[]).filter((m) => !m.key.startsWith('_wc_order_attribution'));

  // Positionen: die bestehende Position mit ihrer ID ueberschreiben, alle
  // uebrigen entfernen. Ohne ID haengt WooCommerce eine ZUSAETZLICHE Position
  // an. Entfernen geht ueber quantity 0 (Produkt), name null (Gebuehr) bzw.
  // method_id null (Versand).
  // product_id beim Ueberschreiben weglassen: das Produkt bleibt dasselbe.
  const oldLines = existing.line_items ?? [];
  const oldFees = existing.fee_lines ?? [];
  const oldShipping = existing.shipping_lines ?? [];

  const newLine = body.line_items?.[0];
  const newFee = body.fee_lines?.[0];
  const newShipping = body.shipping_lines?.[0];

  const lineItems: any[] = [];
  if (newLine) {
    if (oldLines[0]) {
      const rest = { ...newLine };
      delete rest.product_id;
      lineItems.push({ id: oldLines[0].id, ...rest });
      oldLines.slice(1).forEach((l) => lineItems.push({ id: l.id, quantity: 0 }));
    } else {
      lineItems.push(newLine);
    }
  } else {
    oldLines.forEach((l) => lineItems.push({ id: l.id, quantity: 0 }));
  }

  const feeLines: any[] = [];
  if (newFee) {
    if (oldFees[0]) {
      feeLines.push({ id: oldFees[0].id, ...newFee });
      oldFees.slice(1).forEach((f) => feeLines.push({ id: f.id, name: null }));
    } else {
      feeLines.push(newFee);
    }
  } else {
    oldFees.forEach((f) => feeLines.push({ id: f.id, name: null }));
  }

  const shippingLines: any[] = [];
  if (newShipping) {
    if (oldShipping[0]) {
      shippingLines.push({ id: oldShipping[0].id, ...newShipping });
      oldShipping.slice(1).forEach((s) => shippingLines.push({ id: s.id, method_id: null }));
    } else {
      shippingLines.push(newShipping);
    }
  } else {
    oldShipping.forEach((s) => shippingLines.push({ id: s.id, method_id: null }));
  }

  delete body.line_items;
  delete body.fee_lines;
  delete body.shipping_lines;
  if (lineItems.length) body.line_items = lineItems;
  if (feeLines.length) body.fee_lines = feeLines;
  if (shippingLines.length) body.shipping_lines = shippingLines;

  const res = await wooRequest('PUT', `/orders/${existing.id}`, body);
  if (!res.ok) throw new Error(`Shop-Bestellung #${existing.id} nicht aktualisiert: ${await failText(res)}`);
  const data = await res.json();
  return { wooOrderId: String(data.id), total: String(data.total ?? '') };
}
