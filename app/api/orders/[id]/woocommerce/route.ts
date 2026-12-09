import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  createWooOrderForInternal,
  updateWooOrderForInternal,
  getWooOrder,
  WOO_UPDATABLE_STATUSES,
  WOO_CLOSED_STATUSES,
} from '@/lib/woocommerce';
import { z } from 'zod';

// Raten-Modi (deposit/balance) gibt es nicht mehr: Rechnungen gehen nur noch
// über den vollen Endbetrag in den Shop.
const BodySchema = z.object({
  amountCents: z.number().int().positive().optional(),
  customLabel: z.string().optional(),
  // Die verknüpfte Shop-Bestellung ist storniert/erstattet/gelöscht und der
  // Nutzer hat bestätigt, dass eine neue angelegt werden soll.
  replaceClosed: z.boolean().optional(),
});

// Läuft für einen Auftrag schon eine Übertragung, wird ein zweiter Aufruf
// abgewiesen (Doppelklick, zwei offene Fenster). Die App läuft als ein
// Dauerprozess, daher reicht die Sperre im Speicher.
const inFlight = new Set<string>();

const ORDER_INCLUDE = {
  customer: true,
  assignee: true,
  specs: true,
  items: { include: { priceItem: true } },
  images: true,
  messages: { include: { sender: true } },
} as const;

function conflict(code: string, message: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: message, code, ...extra }, { status: 409 });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let body: unknown = {};
  try { body = await req.json(); } catch {}
  const parsed = BodySchema.safeParse(body);
  const opts = parsed.success ? parsed.data : {};
  const isExtra = !!opts.customLabel;
  const lockKey = isExtra ? `${id}:extra` : id;

  if (inFlight.has(lockKey)) {
    return conflict('SYNC_RUNNING', 'Die Übertragung an den Shop läuft bereits.');
  }
  inFlight.add(lockKey);

  try {
    const order = await prisma.order.findUnique({ where: { id } });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const wooOpts = { amountCents: opts.amountCents, customLabel: opts.customLabel };

    // Extrakosten sind bewusst eigene Bestellungen und ändern die
    // Verknüpfung zur Hauptbestellung nicht -- vorher überschrieb ihre
    // Nummer die der Hauptbestellung.
    if (isExtra) {
      const { wooOrderId } = await createWooOrderForInternal(id, wooOpts);
      const updated = await prisma.order.findUnique({ where: { id }, include: ORDER_INCLUDE });
      return NextResponse.json({ ...updated, shopAction: 'created', shopOrderId: wooOrderId });
    }

    let shopAction: 'created' | 'updated' | 'recovered' = 'created';
    let wooOrderId: string;

    const existing = order.wcOrderId ? await getWooOrder(order.wcOrderId) : null;
    if (order.wcOrderId && existing && !WOO_CLOSED_STATUSES.includes(existing.status)) {
      if (!WOO_UPDATABLE_STATUSES.includes(existing.status)) {
        // Bezahlt oder in Bearbeitung: nicht nachträglich den Betrag ändern.
        return conflict(
          'SHOP_ORDER_PAID',
          `Shop-Bestellung #${existing.id} ist bereits bezahlt (${existing.status}) und wird nicht mehr geändert. Nachforderungen bitte über „Extrakosten“.`,
          { shopOrderId: String(existing.id), shopStatus: existing.status },
        );
      }
      ({ wooOrderId } = await updateWooOrderForInternal(id, existing, wooOpts));
      shopAction = 'updated';
    } else {
      // Keine Verknüpfung, oder die verknüpfte Bestellung ist storniert /
      // gelöscht. Im zweiten Fall erst nach Rückfrage neu anlegen.
      if (order.wcOrderId && !opts.replaceClosed) {
        return conflict(
          'SHOP_ORDER_CLOSED',
          existing
            ? `Shop-Bestellung #${existing.id} ist ${existing.status === 'cancelled' ? 'storniert' : existing.status === 'refunded' ? 'erstattet' : 'gelöscht'}.`
            : `Shop-Bestellung #${order.wcOrderId} gibt es im Shop nicht mehr.`,
          { shopOrderId: order.wcOrderId, shopStatus: existing?.status ?? 'missing' },
        );
      }
      const created = await createWooOrderForInternal(id, wooOpts, order.wcOrderId ?? undefined);
      wooOrderId = created.wooOrderId;
      if (created.recovered) shopAction = 'recovered';
    }

    const updated = await prisma.order.update({
      where: { id },
      data: {
        wcOrderId: wooOrderId,
        finalAmountCents: opts.amountCents ?? undefined,
      },
      include: ORDER_INCLUDE,
    });

    return NextResponse.json({ ...updated, shopAction, shopOrderId: wooOrderId });
  } catch (error) {
    console.error('Woo sync error:', error instanceof Error ? error.message : error);
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: 'Woo sync failed', details }, { status: 500 });
  } finally {
    inFlight.delete(lockKey);
  }
}
