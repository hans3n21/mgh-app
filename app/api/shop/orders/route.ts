import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { listOpenOrders } from '@/lib/shop/orders';

export const dynamic = 'force-dynamic';

// GET /api/shop/orders -> bezahlte, noch nicht verschickte Shop-Bestellungen (aelteste zuerst)
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    return NextResponse.json({ orders: await listOpenOrders() });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
