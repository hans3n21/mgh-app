import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { createLabel, getLabelPdf, getLabelState, isSnippetMissing } from '@/lib/shop/dhl';
import { forgetPackOrder, setWaiting } from '@/lib/shop/orders';
import { findLabelPrinter, printLabel } from '@/lib/shop/print';
import type { LabelInfo } from '@/lib/shop/types';
import { WooError } from '@/lib/shop/woo-api';

export const dynamic = 'force-dynamic';

async function orderId(params: Promise<{ id: string }>) {
  const id = Number((await params).id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function shopError(e: unknown) {
  if (e instanceof WooError) return e.detail || e.message;
  return (e as Error).message;
}

// GET /api/shop/orders/[id]/label -> Label-Stand, Paketarten, Vorgaben, gefundener Drucker
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = await orderId(params);
  if (!id) return NextResponse.json({ error: 'Ungültige Bestellung' }, { status: 400 });
  const printer = await findLabelPrinter();
  try {
    const state = await getLabelState(id);
    return NextResponse.json({ available: true, printer, ...state } satisfies LabelInfo);
  } catch (e) {
    if (isSnippetMissing(e)) return NextResponse.json({ available: false, printer } satisfies LabelInfo);
    return NextResponse.json({ available: true, printer, error: shopError(e) } satisfies LabelInfo, { status: 502 });
  }
}

const bodySchema = z.object({
  product: z.string().min(1).max(40),
  weight: z.number().positive().max(1000),
  print: z.boolean().default(true),
});

// POST /api/shop/orders/[id]/label { product, weight, print } -> Label bei DHL erstellen, optional drucken.
// Das Plugin setzt die Bestellung danach auf "Abgeschlossen" (Versandmail an den Kunden).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = await orderId(params);
  if (!id) return NextResponse.json({ error: 'Ungültige Bestellung' }, { status: 400 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Ungültige Angaben' }, { status: 400 });

  let state;
  try {
    state = await createLabel(id, parsed.data.product, parsed.data.weight);
  } catch (e) {
    return NextResponse.json({ error: shopError(e) }, { status: 502 });
  } finally {
    forgetPackOrder(id);
  }

  // Verschickt: "Wartet auf ..." hat sich erledigt.
  if (state.label) await setWaiting(id, '', null).catch(() => null);

  let printed: string | null = null;
  let printError: string | null = null;
  if (parsed.data.print && state.label?.hasPdf) {
    try {
      const { pdf, filename } = await getLabelPdf(id);
      printed = await printLabel(pdf, filename);
    } catch (e) {
      printError = shopError(e);
    }
  }
  return NextResponse.json({ available: true, printer: printed, ...state, printed: !!printed, printError });
}
