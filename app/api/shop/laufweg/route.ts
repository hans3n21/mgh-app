import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { laufwegSchema } from '@/lib/shop/laufweg';
import { LaufwegConflict, loadLaufweg, saveLaufweg } from '@/lib/shop/laufweg-store';

export const dynamic = 'force-dynamic';

// GET /api/shop/laufweg  -> gespeicherte Reihenfolge der Kategorien im Lager
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json(await loadLaufweg());
}

// PUT /api/shop/laufweg?base=<updatedAt>  { v: 1, items: [...], products: {...} }
// base = Stand, von dem die Aenderung ausgeht ('' = noch nie gespeichert). Hat
// seitdem jemand anderes gespeichert: 409 { error, current }, nichts wird ueberschrieben.
export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const parsed = laufwegSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Ungültiger Laufweg' }, { status: 400 });
  const base = req.nextUrl.searchParams.get('base');
  try {
    return NextResponse.json(await saveLaufweg(parsed.data, base === null ? undefined : base));
  } catch (e) {
    if (e instanceof LaufwegConflict) return NextResponse.json({ error: e.message, current: e.current }, { status: 409 });
    throw e;
  }
}

// POST: wie PUT. Der Browser kann beim Schliessen der Seite nur noch POST
// verschicken (navigator.sendBeacon), damit die letzte Aenderung nicht verloren geht.
export const POST = PUT;
