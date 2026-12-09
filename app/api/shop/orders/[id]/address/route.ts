import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { updateShippingAddress } from '@/lib/shop/orders';
import { WooError } from '@/lib/shop/woo-api';

export const dynamic = 'force-dynamic';

const text = (max: number) => z.string().trim().max(max);
const bodySchema = z.object({
  first_name: text(100),
  last_name: text(100),
  company: text(100),
  address_1: text(200).min(1),
  address_2: text(200),
  postcode: text(20).min(1),
  city: text(100).min(1),
  country: z.string().trim().regex(/^[A-Z]{2}$/),
});

// PUT /api/shop/orders/[id]/address -> Lieferadresse der Shop-Bestellung korrigieren, gibt die neue Packliste zurueck
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Ungültige Bestellung' }, { status: 400 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Straße, PLZ und Ort müssen ausgefüllt sein.' }, { status: 400 });
  try {
    return NextResponse.json(await updateShippingAddress(id, parsed.data));
  } catch (e) {
    const msg = e instanceof WooError ? e.detail || e.message : (e as Error).message;
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
