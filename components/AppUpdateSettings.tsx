"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';

// Spiegelt lib/app-update.ts (dort serverseitig, hier nur die Form der Antwort).
interface CommitInfo {
  sha: string;
  short: string;
  author: string;
  date: string;
  subject: string;
}

interface UpdateRunStatus {
  runId: string;
  mode: 'Manual' | 'Button';
  state: 'running' | 'success' | 'up_to_date' | 'rolled_back' | 'failed';
  phase: string;
  message: string;
  from: string;
  to: string;
  requestedBy: string;
  startedAt: string;
  finishedAt: string | null;
  warnings: string[];
}

type StatusResponse =
  | { enabled: false; reason?: string }
  | {
      enabled: true;
      running: boolean;
      runningRunId: string | null;
      local: { branch: string; head: CommitInfo | null; dirtyFiles: string[] } | null;
      lastRun: UpdateRunStatus | null;
      logTail: string;
    };

interface CheckResult {
  remoteSha: string;
  commits: CommitInfo[];
  canFastForward: boolean;
  checkedAt: string;
}

const PHASES: Record<string, string> = {
  preflight: 'Vorprüfung',
  stopping: 'App wird beendet',
  pull: 'Änderungen holen',
  install: 'Abhängigkeiten installieren',
  generate: 'Datenbank-Client erzeugen',
  build: 'App bauen (dauert etwa eine Minute)',
  migrate: 'Datenbank-Schema aktualisieren',
  rollback: 'Fehler – alter Stand wird wiederhergestellt',
  starting: 'App startet',
  local_ai: 'Lokale KI einrichten',
  done: 'Fertig',
};

const RESULT: Record<UpdateRunStatus['state'], { label: string; className: string }> = {
  running: { label: 'Läuft', className: 'bg-sky-900/50 text-sky-200 border-sky-700' },
  success: { label: 'Update installiert', className: 'bg-green-900/50 text-green-300 border-green-700' },
  up_to_date: { label: 'War schon aktuell', className: 'bg-slate-800 text-slate-300 border-slate-700' },
  rolled_back: {
    label: 'Fehlgeschlagen – alter Stand wiederhergestellt',
    className: 'bg-amber-900/40 text-amber-200 border-amber-700',
  },
  failed: { label: 'Fehlgeschlagen', className: 'bg-red-900/50 text-red-300 border-red-700' },
};

const POLL_MS = 3000;
// Pull + npm install + Build + Start liegen bei 3–5 Minuten; mit Rückweg
// länger. Danach nicht ewig weiterfragen.
const POLL_GIVE_UP_MS = 20 * 60 * 1000;

function formatDate(iso: string | null | undefined) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
}

const BUTTON =
  'w-full sm:w-auto px-2.5 py-1.5 sm:px-3 bg-slate-800 hover:bg-slate-700 disabled:bg-slate-800/60 disabled:cursor-not-allowed border border-slate-700 rounded text-xs sm:text-sm font-medium text-slate-100';

export default function AppUpdateSettings() {
  const { data: session } = useSession();
  const isAdmin = session?.user?.role === 'admin' || session?.user?.role === 'admin_no_feedback';

  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lauf, auf dessen Ende wir warten (selbst gestartet oder beim Laden schon aktiv).
  const [waitingFor, setWaitingFor] = useState<{ runId: string; since: number } | null>(null);
  const [offline, setOffline] = useState(false);
  const [gaveUp, setGaveUp] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (): Promise<StatusResponse | null> => {
    try {
      const res = await fetch('/api/admin/update', { cache: 'no-store' });
      // Während des Neustarts antwortet der Server gar nicht oder mit 5xx.
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as StatusResponse;
      setStatus(data);
      setOffline(false);
      return data;
    } catch {
      setOffline(true);
      return null;
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    void load().then((data) => {
      if (data?.enabled && data.running && data.runningRunId) {
        setWaitingFor({ runId: data.runningRunId, since: Date.now() });
      }
    });
  }, [isAdmin, load]);

  // Abfrage, solange ein Lauf aussteht.
  useEffect(() => {
    if (!waitingFor) return;
    let cancelled = false;
    const tick = async () => {
      const data = await load();
      if (cancelled) return;
      const done =
        data?.enabled &&
        !data.running &&
        data.lastRun?.runId === waitingFor.runId &&
        data.lastRun.state !== 'running';
      if (done) {
        setWaitingFor(null);
        setCheck(null);
        setShowLog(data.lastRun?.state !== 'success');
        return;
      }
      if (Date.now() - waitingFor.since > POLL_GIVE_UP_MS) {
        setWaitingFor(null);
        setGaveUp(true);
        return;
      }
      timer.current = setTimeout(tick, POLL_MS);
    };
    timer.current = setTimeout(tick, POLL_MS);
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [waitingFor, load]);

  const runCheck = async () => {
    setChecking(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/update/check', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Prüfung fehlgeschlagen');
      setCheck(data as CheckResult);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Prüfung fehlgeschlagen');
    } finally {
      setChecking(false);
    }
  };

  const install = async () => {
    if (!check) return;
    const ok = confirm(
      `${check.commits.length} Änderung(en) installieren?\n\n` +
        'Die App wird dafür beendet und ist etwa 3–5 Minuten für alle nicht erreichbar. ' +
        'Ungespeicherte Eingaben anderer gehen dabei verloren.\n\n' +
        'Schlägt ein Schritt fehl, kehrt das Update automatisch zum jetzigen Stand zurück.'
    );
    if (!ok) return;
    setStarting(true);
    setError(null);
    setGaveUp(false);
    try {
      const res = await fetch('/api/admin/update', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update ließ sich nicht starten');
      setWaitingFor({ runId: data.runId, since: Date.now() });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Update ließ sich nicht starten');
    } finally {
      setStarting(false);
    }
  };

  if (!isAdmin) return null;

  const header = (
    <div>
      <div className="font-semibold">App-Update</div>
      <div className="text-xs text-slate-400 mt-1">
        Neue Version von GitHub (main) auf dem Hauptrechner installieren
      </div>
    </div>
  );

  if (!status && !offline) {
    return (
      <div className="rounded-xl border border-slate-800 p-3 space-y-3">
        {header}
        <div className="text-sm text-slate-400">Lade…</div>
      </div>
    );
  }

  if (status && !status.enabled) {
    return (
      <div className="rounded-xl border border-slate-800 p-3 space-y-2">
        {header}
        <div className="text-sm text-slate-400">{status.reason}</div>
      </div>
    );
  }

  const enabledStatus = status && status.enabled ? status : null;
  const local = enabledStatus?.local ?? null;
  const lastRun = enabledStatus?.lastRun ?? null;
  const busy = Boolean(waitingFor) || Boolean(enabledStatus?.running);
  const dirty = (local?.dirtyFiles.length ?? 0) > 0;
  const wrongBranch = local ? local.branch !== 'main' : false;
  const blockedReason = dirty
    ? 'Im Arbeitsordner auf dem Hauptrechner gibt es nicht committete Änderungen – Update gesperrt.'
    : wrongBranch
      ? `Der Arbeitsordner steht auf Branch „${local?.branch}“ statt main – Update gesperrt.`
      : check && !check.canFastForward
        ? 'Der lokale Stand hat eigene Commits, die nicht auf GitHub sind – Update gesperrt.'
        : null;

  return (
    <div className="rounded-xl border border-slate-800 p-3 space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        {header}
        <button onClick={runCheck} disabled={checking || busy} className={BUTTON}>
          {checking ? 'Prüfe…' : 'Nach Updates suchen'}
        </button>
      </div>

      {local?.head && (
        <div className="text-sm text-slate-300">
          Installiert: <span className="font-mono text-slate-200">{local.head.short}</span>
          <span className="text-slate-400"> · {formatDate(local.head.date)} · </span>
          {local.head.subject}
        </div>
      )}

      {error && (
        <div className="p-2 rounded text-sm bg-red-900/50 text-red-300 border border-red-700">{error}</div>
      )}

      {offline && !busy && <div className="text-sm text-slate-400">Stand ließ sich nicht abrufen.</div>}

      {busy && (
        <div className="p-2 rounded text-sm bg-sky-900/40 text-sky-100 border border-sky-700 space-y-1">
          <div className="font-medium">Update läuft…</div>
          {offline ? (
            <div>
              Die App ist gerade beendet und wird aktualisiert. Diese Seite meldet sich, sobald sie wieder
              läuft (meist nach 3–5 Minuten).
            </div>
          ) : (
            <div>
              Schritt: {PHASES[lastRun?.state === 'running' ? lastRun.phase : 'preflight'] ?? lastRun?.phase}
            </div>
          )}
        </div>
      )}

      {gaveUp && (
        <div className="p-2 rounded text-sm bg-amber-900/40 text-amber-200 border border-amber-700">
          Seit 20 Minuten keine Rückmeldung. Bitte am Hauptrechner nachsehen (Log unter .update\logs\).
        </div>
      )}

      {check && !busy && (
        <div className="border-t border-slate-700 pt-3 space-y-2">
          {check.commits.length === 0 ? (
            <div className="text-sm text-slate-300">
              Die App ist auf dem neuesten Stand (geprüft {formatDate(check.checkedAt)}).
            </div>
          ) : (
            <>
              <div className="text-sm font-medium">{check.commits.length} neue Änderung(en) auf GitHub:</div>
              <ul className="max-h-64 overflow-y-auto space-y-1 text-sm">
                {check.commits.map((c) => (
                  <li key={c.sha} className="flex gap-2">
                    <span className="font-mono text-xs text-slate-500 pt-0.5 shrink-0">{c.short}</span>
                    <span className="text-slate-200">
                      {c.subject}
                      <span className="text-xs text-slate-500"> · {formatDate(c.date)}</span>
                    </span>
                  </li>
                ))}
              </ul>
              {blockedReason ? (
                <div className="p-2 rounded text-sm bg-amber-900/40 text-amber-200 border border-amber-700">
                  {blockedReason}
                </div>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <button
                    onClick={install}
                    disabled={starting}
                    className="w-full sm:w-auto px-3 py-1.5 rounded text-sm font-medium border border-sky-600 bg-sky-700 hover:bg-sky-600 disabled:opacity-60 text-white"
                  >
                    {starting ? 'Starte…' : 'Update installieren'}
                  </button>
                  <span className="text-xs text-slate-400">
                    Die App ist dabei etwa 3–5 Minuten nicht erreichbar.
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {lastRun && lastRun.state !== 'running' && !busy && (
        <div className="border-t border-slate-700 pt-3 space-y-2">
          <div className="text-xs text-slate-400">
            Letzter Lauf: {formatDate(lastRun.finishedAt || lastRun.startedAt)}
            {lastRun.mode === 'Manual' ? ' · per update.bat' : lastRun.requestedBy ? ` · ${lastRun.requestedBy}` : ''}
          </div>
          <div className={`p-2 rounded text-sm border ${RESULT[lastRun.state]?.className ?? ''}`}>
            <div className="font-medium">{RESULT[lastRun.state]?.label ?? lastRun.state}</div>
            {lastRun.message && <div className="mt-0.5">{lastRun.message}</div>}
            {lastRun.warnings?.map((w) => (
              <div key={w} className="mt-1 text-xs opacity-90">
                Hinweis: {w}
              </div>
            ))}
          </div>
          {lastRun.state === 'success' && lastRun.mode === 'Button' && (
            <button onClick={() => window.location.reload()} className={BUTTON}>
              Seite neu laden (neue Version)
            </button>
          )}
          {enabledStatus?.logTail && (
            <div>
              <button
                onClick={() => setShowLog(!showLog)}
                className="flex items-center gap-2 text-sm font-medium hover:text-slate-200 transition-colors"
              >
                <span className={`text-slate-400 transition-transform ${showLog ? 'rotate-90' : ''}`}>▶</span>
                Protokoll
              </button>
              {showLog && (
                <pre className="mt-2 max-h-80 overflow-auto rounded bg-slate-950 border border-slate-800 p-2 text-xs text-slate-300 whitespace-pre-wrap">
                  {enabledStatus.logTail}
                </pre>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
