import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getLabelPdf } from '@/lib/shop/dhl';
import { WooError } from '@/lib/shop/woo-api';

export const dynamic = 'force-dynamic';

// GET /api/shop/orders/[id]/label/pdf -> Label-PDF zum Ansehen oder Drucken am Geraet
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Ungültige Bestellung' }, { status: 400 });
  try {
    const { pdf, filename } = await getLabelPdf(id);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${filename.replace(/[^\w.-]/g, '_')}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (e) {
    const status = e instanceof WooError && e.status === 404 ? 404 : 502;
    const msg = e instanceof WooError ? e.detail || e.message : (e as Error).message;
    return NextResponse.json({ error: msg }, { status });
  }
}
