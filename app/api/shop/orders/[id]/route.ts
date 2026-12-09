import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getPackOrder } from '@/lib/shop/orders';
import { WooError } from '@/lib/shop/woo-api';

export const dynamic = 'force-dynamic';

// GET /api/shop/orders/[id] -> Packliste: Lieferadresse, Teile nach Laufweg sortiert, Bestand aus dem Shop
// (bis 10 Min. aus dem Zwischenspeicher; ?fresh=1 holt neu)
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Ungültige Bestellung' }, { status: 400 });
  try {
    const fresh = req.nextUrl.searchParams.get('fresh') === '1';
    return NextResponse.json(await getPackOrder(id, { fresh }));
  } catch (e) {
    const status = e instanceof WooError && e.status === 404 ? 404 : 502;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
