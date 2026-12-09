import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { UpdateError, checkForUpdates, getAvailability, getRunningLock } from '@/lib/app-update';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * POST /api/admin/update/check
 * `git fetch origin main` und Liste der neuen Commits. Ändert nichts am
 * Arbeitsordner. Nur Admins, nur Hauptrechner.
 */
export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session?.user || !['admin', 'admin_no_feedback'].includes(session.user.role || '')) {
    return NextResponse.json({ error: 'Nur für Admins' }, { status: 401 });
  }

  const availability = getAvailability();
  if (!availability.enabled) {
    return NextResponse.json({ error: availability.reason }, { status: 403 });
  }
  if (await getRunningLock()) {
    return NextResponse.json({ error: 'Es läuft gerade ein Update.' }, { status: 409 });
  }

  try {
    const result = await checkForUpdates();
    return NextResponse.json({ ...result, checkedAt: new Date().toISOString() });
  } catch (error) {
    if (error instanceof UpdateError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[app-update] Prüfung fehlgeschlagen:', error);
    return NextResponse.json({ error: 'Prüfung fehlgeschlagen' }, { status: 500 });
  }
}
