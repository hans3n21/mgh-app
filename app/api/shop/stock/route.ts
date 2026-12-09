import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { updateStock } from '@/lib/shop/catalog';
import { patchCachedStock } from '@/lib/shop/orders';

const bodySchema = z.object({
  updates: z
    .array(
      z.object({
        id: z.number().int().positive(),
        parentId: z.number().int().positive().nullable(),
        stock: z.number().int().min(0).max(100000),
      }),
    )
    .min(1)
    .max(100),
});

// POST /api/shop/stock  { updates: [{ id, parentId, stock }] }
// Schreibt Bestaende in den Shop. parentId ist bei Varianten das Hauptprodukt.
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Ungültige Angaben' }, { status: 400 });
  try {
    const results = await updateStock(parsed.data.updates);
    patchCachedStock(results.filter((r) => !r.error));
    return NextResponse.json({ results });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
