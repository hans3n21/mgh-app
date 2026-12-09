import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { setWaiting } from '@/lib/shop/orders';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({ text: z.string().max(300) });

// PUT /api/shop/orders/[id]/waiting { text } -> "Wartet auf ..." setzen (leer = entfernen).
// Nur in der App-Datenbank, der Shop bleibt unveraendert.
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Ungültige Bestellung' }, { status: 400 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Text zu lang' }, { status: 400 });
  const by = session.user.name || session.user.email || null;
  return NextResponse.json({ waiting: await setWaiting(id, parsed.data.text, by) });
}
