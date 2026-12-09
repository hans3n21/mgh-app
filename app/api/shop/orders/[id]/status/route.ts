import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { SETTABLE_STATUSES, updateOrderStatus } from '@/lib/shop/orders';
import { WooError } from '@/lib/shop/woo-api';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({ status: z.enum(SETTABLE_STATUSES) });

// PUT /api/shop/orders/[id]/status { status: 'processing' | 'on-hold' } -> Status der Shop-Bestellung setzen,
// gibt die neue Packliste zurueck. WooCommerce schickt dabei die eingestellte Kundenmail.
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Ungültige Bestellung' }, { status: 400 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Diesen Status kann die App nicht setzen.' }, { status: 400 });
  try {
    return NextResponse.json(await updateOrderStatus(id, parsed.data.status));
  } catch (e) {
    const msg = e instanceof WooError ? e.detail || e.message : (e as Error).message;
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
