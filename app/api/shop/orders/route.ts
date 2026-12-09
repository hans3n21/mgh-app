import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getOpenOrders } from '@/lib/shop/orders';

export const dynamic = 'force-dynamic';

// GET /api/shop/orders -> offene Shop-Bestellungen, sofort aus dem Speicher (im Hintergrund aufgefrischt);
// ?fresh=1 wartet auf den Shop. Antwort: { orders, loadedAt }
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const fresh = req.nextUrl.searchParams.get('fresh') === '1';
    return NextResponse.json(await getOpenOrders({ fresh }));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
