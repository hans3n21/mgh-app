import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getLabelPdf } from '@/lib/shop/dhl';
import { printLabel } from '@/lib/shop/print';
import { WooError } from '@/lib/shop/woo-api';

export const dynamic = 'force-dynamic';

// POST /api/shop/orders/[id]/label/print -> vorhandenes Label nochmal auf dem Zebra drucken
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Ungültige Bestellung' }, { status: 400 });
  try {
    const { pdf, filename } = await getLabelPdf(id);
    const printer = await printLabel(pdf, filename);
    return NextResponse.json({ printed: true, printer });
  } catch (e) {
    const msg = e instanceof WooError ? e.detail || e.message : (e as Error).message;
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
