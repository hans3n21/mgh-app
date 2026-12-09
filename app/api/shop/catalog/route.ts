import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getCatalog } from '@/lib/shop/catalog';

export const dynamic = 'force-dynamic';

// GET /api/shop/catalog[?refresh=1]
// Produkte, Varianten und Kategorien des Shops aus dem Zwischenspeicher.
// refresh=1 wartet auf einen frischen Abgleich mit dem Shop.
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const force = req.nextUrl.searchParams.get('refresh') === '1';
    const { catalog, refreshing, lastError } = await getCatalog({ force });
    return NextResponse.json({ ...catalog, refreshing, lastError });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
