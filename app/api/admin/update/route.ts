import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import {
  UpdateError,
  getAvailability,
  getLocalState,
  getRunningLock,
  readLastRun,
  readLogTail,
  startUpdate,
} from '@/lib/app-update';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const ADMIN_ROLES = ['admin', 'admin_no_feedback'];

async function getAdmin() {
  const session = await getServerSession(authOptions);
  if (!session?.user || !ADMIN_ROLES.includes(session.user.role || '')) return null;
  return session.user;
}

/**
 * GET /api/admin/update
 * Stand des App-Updates: freigeschaltet?, installierter Commit, läuft gerade
 * ein Update, Ergebnis und Log-Ende des letzten Laufs. Nur Admins.
 */
export async function GET() {
  if (!(await getAdmin())) {
    return NextResponse.json({ error: 'Nur für Admins' }, { status: 401 });
  }

  const availability = getAvailability();
  if (!availability.enabled) {
    return NextResponse.json({ enabled: false, reason: availability.reason });
  }

  const [lock, lastRun] = await Promise.all([getRunningLock(), readLastRun()]);
  // Während eines Laufs ändert das Skript den Arbeitsordner; dann nicht
  // dazwischenfunken.
  const local = lock ? null : await getLocalState().catch(() => null);
  const logTail = await readLogTail(lastRun);

  return NextResponse.json({
    enabled: true,
    running: Boolean(lock),
    runningRunId: lock?.runId ?? null,
    local,
    lastRun,
    logTail,
  });
}

/**
 * POST /api/admin/update
 * Startet das Update (scripts/app-update.ps1) als eigenständigen Prozess.
 * Die App wird dabei beendet und neu gestartet. Nur Admins, nur Hauptrechner.
 */
export async function POST() {
  const user = await getAdmin();
  if (!user) {
    return NextResponse.json({ error: 'Nur für Admins' }, { status: 401 });
  }

  try {
    const label = [user.name, user.email].filter(Boolean).join(' / ') || 'Admin';
    const result = await startUpdate(label);
    console.log(`[app-update] Update gestartet (Lauf ${result.runId}, ${result.commits} Commits)`);
    return NextResponse.json(result, { status: 202 });
  } catch (error) {
    if (error instanceof UpdateError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[app-update] Start fehlgeschlagen:', error);
    return NextResponse.json({ error: 'Update ließ sich nicht starten' }, { status: 500 });
  }
}
