// Gemeinsamer Ablauf für „Auftrag in Shop“ (Auftragsseite und Posteingang):
// Rückfrage, Übertragung, Sonderfälle. Ob angelegt oder aktualisiert wird,
// entscheidet der Server anhand der gespeicherten Shop-Nummer.

export interface ShopSyncResult {
  ok: boolean;
  /** Aktualisierter Auftrag aus der Antwort, falls übertragen. */
  order?: any;
}

function shippingNote(shippingCents?: number | null): string {
  return (shippingCents ?? 0) > 0
    ? `\n\nVersand ${((shippingCents as number) / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 })} € geht als eigene Position mit.`
    : '';
}

export async function syncOrderToShop(opts: {
  orderId: string;
  amountCents?: number;
  shopOrderId?: string | null;
  shippingCents?: number | null;
}): Promise<ShopSyncResult> {
  const question = opts.shopOrderId
    ? `Shop-Bestellung #${opts.shopOrderId} mit dem aktuellen Stand des Auftrags aktualisieren?\n\nEs wird keine neue Bestellung angelegt.`
    : 'Auftrag jetzt im Shop anlegen?';
  if (!confirm(question + shippingNote(opts.shippingCents))) return { ok: false };

  const send = (replaceClosed = false) =>
    fetch(`/api/orders/${encodeURIComponent(opts.orderId)}/woocommerce`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amountCents: opts.amountCents, ...(replaceClosed ? { replaceClosed: true } : {}) }),
    });

  let res = await send();
  let data: any = await res.json().catch(() => ({}));

  if (res.status === 409 && data.code === 'SHOP_ORDER_CLOSED') {
    if (!confirm(`${data.error}\n\nNeue Bestellung im Shop anlegen?`)) return { ok: false };
    res = await send(true);
    data = await res.json().catch(() => ({}));
  }

  if (!res.ok) {
    alert(res.status === 409 ? data.error : `Shop-Übertragung fehlgeschlagen: ${data.details || data.error || res.status}`);
    return { ok: false };
  }

  const nr = data.shopOrderId ?? data.wcOrderId;
  alert(
    data.shopAction === 'updated'
      ? `Shop-Bestellung #${nr} aktualisiert.`
      : data.shopAction === 'recovered'
        ? `Der Shop hat sich nicht sauber zurückgemeldet, die Bestellung #${nr} wurde aber angelegt und ist jetzt verknüpft.`
        : `Shop-Bestellung #${nr} angelegt.`,
  );
  return { ok: true, order: data };
}
