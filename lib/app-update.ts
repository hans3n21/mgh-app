/**
 * App-Update per Knopf (Einstellungen → App-Update), nur auf dem Hauptrechner.
 *
 * Die App selbst prüft nur und stößt an; die eigentliche Arbeit macht
 * scripts/app-update.ps1 (dasselbe Skript wie update.bat). Es beendet die App,
 * aktualisiert, baut, migriert und startet sie wieder. Fortschritt und Ergebnis
 * legt es in .update/status.json und .update/logs/ ab; die liest diese Datei
 * hier nach dem Neustart wieder aus.
 *
 * Warum der Umweg über WMI (Win32_Process.Create): Ein Kindprozess der App
 * stirbt mit ihr. Läuft die App als geplante Aufgabe, steckt alles, was sie
 * startet, im Job-Objekt der Aufgabe, und Beenden der Aufgabe beendet auch den
 * Updater, selbst mit `detached`. Über WMI erzeugt WmiPrvSE den Prozess: kein
 * Job, kein Elternprozess aus dem App-Baum (am 09.12.2026 so geprüft).
 */
import { execFile } from 'child_process';
import { promisify } from 'util';
import { promises as fs } from 'fs';
import path from 'path';
import { randomBytes } from 'crypto';

const execFileAsync = promisify(execFile);

const PROJECT_DIR = process.cwd();
const STATE_DIR = path.join(PROJECT_DIR, '.update');
const STATUS_FILE = path.join(STATE_DIR, 'status.json');
const LOCK_FILE = path.join(STATE_DIR, 'lock');
const SCRIPT = path.join(PROJECT_DIR, 'scripts', 'app-update.ps1');

export type UpdateState = 'running' | 'success' | 'up_to_date' | 'rolled_back' | 'failed';

export interface UpdateRunStatus {
  runId: string;
  mode: 'Manual' | 'Button';
  state: UpdateState;
  phase: string;
  message: string;
  from: string;
  to: string;
  requestedBy: string;
  startedAt: string;
  finishedAt: string | null;
  log: string;
  warnings: string[];
}

export interface CommitInfo {
  sha: string;
  short: string;
  author: string;
  date: string;
  subject: string;
}

export interface LocalState {
  branch: string;
  head: CommitInfo | null;
  dirtyFiles: string[];
}

export class UpdateError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/**
 * Nur auf dem Hauptrechner: Freigabe per `.env` (APP_SELF_UPDATE=1) und nur im
 * Produktionsstart. Im Dev-Server (`next dev`) wäre ein Neustart über
 * start-mgh-app-production.bat ohnehin falsch.
 */
export function getAvailability(): { enabled: boolean; reason?: string } {
  if (process.platform !== 'win32') {
    return { enabled: false, reason: 'Nur unter Windows verfügbar.' };
  }
  if (process.env.APP_SELF_UPDATE?.trim() !== '1') {
    return {
      enabled: false,
      reason: 'Update per Knopf ist nur auf dem Hauptrechner freigeschaltet (APP_SELF_UPDATE=1 in dessen .env).',
    };
  }
  if (process.env.NODE_ENV !== 'production') {
    return { enabled: false, reason: 'Nur im Produktionsstart (start-mgh-app-production.bat), nicht im Dev-Server.' };
  }
  return { enabled: true };
}

async function git(args: string[], timeoutMs = 15_000): Promise<string> {
  const { stdout } = await execFileAsync('git', args, {
    cwd: PROJECT_DIR,
    timeout: timeoutMs,
    windowsHide: true,
    maxBuffer: 4 * 1024 * 1024,
    // Nie auf eine Anmeldung warten; das Repo ist öffentlich.
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
  });
  return stdout.trim();
}

async function gitOk(args: string[]): Promise<boolean> {
  try {
    await git(args);
    return true;
  } catch {
    return false;
  }
}

const LOG_FORMAT = ['%H', '%h', '%an', '%aI', '%s'].join('%x1f');

function parseCommits(out: string): CommitInfo[] {
  return out
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [sha, short, author, date, subject] = line.split('\x1f');
      return { sha, short, author, date, subject };
    });
}

export async function getLocalState(): Promise<LocalState> {
  const [branch, headOut, porcelain] = await Promise.all([
    git(['rev-parse', '--abbrev-ref', 'HEAD']),
    git(['log', '-1', `--format=${LOG_FORMAT}`]),
    git(['status', '--porcelain', '--untracked-files=no']),
  ]);
  const dirtyFiles = porcelain
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    // npm install schreibt sie um; das Update-Skript setzt sie zurück.
    .filter((l) => !l.endsWith(' package-lock.json'));
  return { branch, head: parseCommits(headOut)[0] ?? null, dirtyFiles };
}

/** `git fetch` und Liste der Commits, die auf origin/main neu sind. */
export async function checkForUpdates(): Promise<{
  remoteSha: string;
  commits: CommitInfo[];
  canFastForward: boolean;
}> {
  try {
    await git(['fetch', 'origin', 'main'], 60_000);
  } catch {
    throw new UpdateError(502, 'GitHub ist nicht erreichbar (git fetch fehlgeschlagen).');
  }
  const [remoteSha, log] = await Promise.all([
    git(['rev-parse', 'origin/main']),
    git(['log', '--max-count=200', `--format=${LOG_FORMAT}`, 'HEAD..origin/main']),
  ]);
  const canFastForward = await gitOk(['merge-base', '--is-ancestor', 'HEAD', 'origin/main']);
  return { remoteSha, commits: parseCommits(log), canFastForward };
}

async function readJsonFile<T>(file: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(file, 'utf8');
    return JSON.parse(raw.replace(/^﻿/, '')) as T;
  } catch {
    return null;
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // EPERM: Prozess existiert, gehört aber einem anderen Konto.
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Läuft gerade ein Update? Eine Sperre ohne lebenden Prozess zählt nicht. */
export async function getRunningLock(): Promise<{ pid: number; runId: string; startedAt: string } | null> {
  const lock = await readJsonFile<{ pid: number; runId: string; startedAt: string }>(LOCK_FILE);
  if (!lock || typeof lock.pid !== 'number') return null;
  return isAlive(lock.pid) ? lock : null;
}

export async function readLastRun(): Promise<UpdateRunStatus | null> {
  return readJsonFile<UpdateRunStatus>(STATUS_FILE);
}

export async function readLogTail(run: UpdateRunStatus | null, maxLines = 150): Promise<string> {
  if (!run?.log || !/^logs\/update-[\w-]+\.log$/.test(run.log)) return '';
  try {
    const raw = await fs.readFile(path.join(STATE_DIR, run.log), 'utf8');
    const lines = raw.replace(/^﻿/, '').split(/\r?\n/);
    return lines.slice(-maxLines).join('\n');
  } catch {
    return '';
  }
}

function newRunId(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${randomBytes(2).toString('hex')}`;
}

/**
 * Prüft alles noch einmal und startet dann scripts/app-update.ps1 als
 * eigenständigen Prozess. Das Skript prüft selbst erneut (Sperre, saubere
 * Arbeitskopie, Fast-Forward), bevor es etwas anfasst.
 */
// Zwischen dem Start des Skripts und dem Anlegen seiner Sperre vergeht etwa
// eine Sekunde. Ein zweiter Klick in dieser Zeit bekäme sonst „gestartet“
// zurück, sein Skript bricht aber an der Sperre ab (im Test so gesehen).
let lastStartAt = 0;
const START_GUARD_MS = 2 * 60 * 1000;

export async function startUpdate(requestedBy: string): Promise<{ runId: string; commits: number }> {
  const availability = getAvailability();
  if (!availability.enabled) throw new UpdateError(403, availability.reason ?? 'Nicht verfügbar.');

  if (Date.now() - lastStartAt < START_GUARD_MS || (await getRunningLock())) {
    throw new UpdateError(409, 'Es läuft bereits ein Update.');
  }
  lastStartAt = Date.now();
  try {
    return await launchUpdate(requestedBy);
  } catch (e) {
    lastStartAt = 0;
    throw e;
  }
}

async function launchUpdate(requestedBy: string): Promise<{ runId: string; commits: number }> {

  const local = await getLocalState();
  if (local.branch !== 'main') {
    throw new UpdateError(409, `Der Arbeitsordner steht auf Branch „${local.branch}“ statt main.`);
  }
  if (local.dirtyFiles.length > 0) {
    throw new UpdateError(409, 'Im Arbeitsordner gibt es nicht committete Änderungen. Update nicht möglich.');
  }

  const remote = await checkForUpdates();
  if (remote.commits.length === 0) throw new UpdateError(409, 'Die App ist schon auf dem neuesten Stand.');
  if (!remote.canFastForward) {
    throw new UpdateError(409, 'Der lokale Stand hat eigene Commits, die nicht auf GitHub sind. Update nicht möglich.');
  }

  try {
    await fs.access(SCRIPT);
  } catch {
    throw new UpdateError(500, 'scripts/app-update.ps1 fehlt.');
  }

  const runId = newRunId();
  const port = Number(process.env.PORT) || 3000;
  const requestedByB64 = Buffer.from(requestedBy || 'unbekannt', 'utf8').toString('base64');
  const commandLine = [
    'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden',
    `-File "${SCRIPT}"`,
    '-Mode Button',
    `-ProjectDir "${PROJECT_DIR}"`,
    `-AppPid ${process.pid}`,
    `-RunId ${runId}`,
    `-Port ${port}`,
    `-RequestedBy ${requestedByB64}`,
  ].join(' ');

  const psQuote = (s: string) => `'${s.replace(/'/g, "''")}'`;
  const launcher = [
    "$ErrorActionPreference = 'Stop'",
    '$si = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }',
    `$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ${psQuote(commandLine)}; CurrentDirectory = ${psQuote(PROJECT_DIR)}; ProcessStartupInformation = $si }`,
    'if ($r.ReturnValue -ne 0) { Write-Output "WMI-Fehler $($r.ReturnValue)"; exit 1 }',
    'Write-Output $r.ProcessId',
  ].join('; ');

  try {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(launcher, 'utf16le').toString('base64')],
      { cwd: PROJECT_DIR, timeout: 30_000, windowsHide: true }
    );
  } catch (e) {
    const detail = (e as { stdout?: string }).stdout?.trim();
    throw new UpdateError(500, `Update-Prozess ließ sich nicht starten${detail ? ` (${detail})` : ''}.`);
  }

  return { runId, commits: remote.commits.length };
}
