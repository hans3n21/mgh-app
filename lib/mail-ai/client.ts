// Anbindung an den lokalen Analysedienst (services/mail-ai). Der Dienst laeuft
// auf demselben Rechner bzw. im LAN; Mailtexte gehen nie an einen Cloud-Dienst.
// Faellt er aus, arbeitet die App mit den Regeln weiter (kein Fehler nach aussen).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { localOrigin } from '@/lib/mail-ai/local-origin';
import { isWorkshopTerm } from '@/lib/mail/workshop-terms';
import type { EntityType, ExtractedEntity } from '@/lib/mail/extraction';

export const MAIL_AI_KEY = 'mail-ai:service';
export const DEFAULT_BASE_URL = 'http://127.0.0.1:8766';
const MAX_TEXT = 60_000;

export type MailAiConfig = { enabled: boolean; baseUrl: string; apiKey: string; apiKeySource?: 'file' | 'stored' | 'none' };

// Alle Rechner teilen sich eine Datenbank und damit eine Einstellung, aber jeder
// Rechner hat seinen eigenen Dienst mit eigenem Schluessel. Laeuft der Dienst auf
// demselben Rechner (127.0.0.1), liest die App den Schluessel deshalb aus dessen
// Datei. So muss kein Schluessel in der Datenbank stehen.
export const LOCAL_TOKEN_FILE = join(process.cwd(), 'services', 'mail-ai', 'data', 'access-token.txt');
const isLoopback = (url: string) => { try { return new URL(url).hostname === '127.0.0.1'; } catch { return false; } };
/** Schluessel aus der Datei des Dienstes auf diesem Rechner, falls die Adresse lokal ist. */
export function localKeyFor(baseUrl: string) {
  return isLoopback(baseUrl) ? localToken() : '';
}
function localToken() {
  try {
    const token = readFileSync(LOCAL_TOKEN_FILE, 'utf8').trim();
    return /^[A-Za-z0-9_-]{32,200}$/.test(token) ? token : '';
  } catch { return ''; }
}

/**
 * Sprachmodell, das update.bat fuer diesen Rechner ausgewaehlt hat (kleinere
 * Variante bei wenig Arbeitsspeicher). Hat Vorrang vor der gemeinsamen
 * Einstellung unter KI-Training, weil jeder Rechner nur sein eigenes Modell hat.
 */
export const LOCAL_MODEL_FILE = join(process.cwd(), 'services', 'mail-ai', 'data', 'ollama-model.txt');
export function localOllamaModel() {
  try {
    const model = readFileSync(LOCAL_MODEL_FILE, 'utf8').trim();
    return /^[A-Za-z0-9._:/-]{1,150}$/.test(model) ? model : '';
  } catch { return ''; }
}

/**
 * KI-Vorschlaege aus Mails an diesem Rechner abgeschaltet? Die Einstellung in der
 * Datenbank gilt fuer alle Rechner; diese Datei nur fuer den einen, auf dem sie liegt
 * (z. B. der Hauptrechner, waehrend woanders weiter probiert wird). Anlegen
 * schaltet ab, Loeschen schaltet wieder ein. Die Personenerkennung bleibt unberuehrt.
 */
export const SUGGESTIONS_OFF_FILE = join(process.cwd(), 'services', 'mail-ai', 'data', 'vorschlaege-aus.txt');
export function localSuggestionsOff() {
  return existsSync(SUGGESTIONS_OFF_FILE) || localAiOff();
}

/**
 * Lokale KI an diesem Rechner ganz aus: keine Personenerkennung ueber den
 * Analysedienst, keine Vorschlaege, kein Ollama. Der Dienst startet dann auch
 * nicht mit der App (Start-MailAi.ps1) und update.bat richtet nichts ein
 * (Install-LocalAi.ps1). Umschalten mit lokale-ki-aus.bat / lokale-ki-an.bat.
 * Bewusst nicht in readMailAiConfig: die Einstellungsseite zeigt und speichert
 * die gemeinsame Einstellung, und die soll fuer die anderen Rechner an bleiben.
 */
export const LOCAL_AI_OFF_FILE = join(process.cwd(), 'services', 'mail-ai', 'data', 'lokale-ki-aus.txt');
export function localAiOff() {
  return existsSync(LOCAL_AI_OFF_FILE);
}

/** Nur das, was in der Datenbank steht (ohne Schluessel aus der lokalen Datei). */
export async function readStoredMailAiConfig(): Promise<{ enabled: boolean; baseUrl: string; apiKey: string }> {
  const row = await prisma.systemSetting.findUnique({ where: { key: MAIL_AI_KEY } });
  const stored = row ? (JSON.parse(row.value) as Partial<MailAiConfig>) : {};
  return { enabled: !!stored.enabled, baseUrl: stored.baseUrl || DEFAULT_BASE_URL, apiKey: stored.apiKey || '' };
}

export const ConfigSchema = z.object({
  enabled: z.boolean(),
  baseUrl: z.string().max(200).refine(value => {
    try { localOrigin(value); return true; } catch { return false; }
  }, 'Lokale oder private IPv4-Adresse erforderlich, z. B. http://127.0.0.1:8766.'),
  apiKey: z.string().min(32).max(200).regex(/^[A-Za-z0-9_-]+$/).optional(),
}).strict();

const globalCache = globalThis as unknown as { __mailAiConfig?: { at: number; config: MailAiConfig } };

export async function readMailAiConfig(fresh = false): Promise<MailAiConfig> {
  const cached = globalCache.__mailAiConfig;
  if (!fresh && cached && Date.now() - cached.at < 30_000) return cached.config;
  const stored = await readStoredMailAiConfig();
  const fileKey = localKeyFor(stored.baseUrl);
  const apiKey = fileKey || stored.apiKey;
  const config: MailAiConfig = { ...stored, apiKey, apiKeySource: fileKey ? 'file' : apiKey ? 'stored' : 'none' };
  globalCache.__mailAiConfig = { at: Date.now(), config };
  return config;
}

export function clearMailAiConfigCache() {
  globalCache.__mailAiConfig = undefined;
}

export class MailAiError extends Error {}

export async function callMailAi(config: MailAiConfig, path: '/health' | '/pii' | '/fields', body: unknown, timeoutMs: number): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${localOrigin(config.baseUrl)}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new MailAiError('Lokaler Analysedienst nicht erreichbar.');
  }
  const raw = await response.text();
  if (raw.length > 2_000_000) throw new MailAiError('Antwort des Analysedienstes zu gross.');
  if (!response.ok) throw new MailAiError(response.status === 401 ? 'Zugriffsschlüssel passt nicht zum Analysedienst.' : `Analysedienst meldet ${response.status}.`);
  try { return JSON.parse(raw); } catch { throw new MailAiError('Ungültige Antwort des Analysedienstes.'); }
}

const PiiResponse = z.object({ entities: z.array(z.object({
  type: z.enum(['name', 'address', 'postalCode', 'email', 'phone', 'iban', 'customerNumber']),
  text: z.string().min(1).max(500), start: z.number().int().nonnegative(), end: z.number().int().positive(),
  confidence: z.number().min(0).max(1),
})).max(2000) });

// Modellfunde unterhalb dieser Sicherheit verwerfen. Adressen hoeher: das Modell
// haelt sonst Werkstattangaben wie "22 Edelstahlbünde" fuer eine Anschrift.
const MIN_CONFIDENCE: Record<string, number> = { name: 0.5, address: 0.9, postalCode: 0.9, email: 0.5, phone: 0.8, iban: 0.8, customerNumber: 0.85 };

/** Antwort des Dienstes pruefen und in Entities der App umwandeln (Quelle "ml"). */
export function toPiiEntities(text: string, raw: unknown): ExtractedEntity[] {
  const parsed = PiiResponse.parse(raw);
  return parsed.entities.filter(e => {
    if (e.end <= e.start || text.slice(e.start, e.end) !== e.text) return false; // Dienst ist nicht vertrauenswuerdig
    if (e.confidence < (MIN_CONFIDENCE[e.type] ?? 0.8)) return false;
    if ((e.type === 'address' || e.type === 'postalCode') && e.text.split(/[\s,]+/).some(isWorkshopTerm)) return false;
    return true;
  }).map(e => ({ type: e.type as EntityType, text: e.text, start: e.start, end: e.end,
    confidence: e.confidence, source: 'ml' as const, pii: true }));
}

/** Wirft bei Ausfall; fuer die Hintergrundpruefung, die spaeter erneut versuchen soll. */
export async function detectPiiStrict(text: string, timeoutMs: number): Promise<ExtractedEntity[]> {
  if (localAiOff()) throw new MailAiError('Lokale KI ist an diesem Rechner ausgeschaltet.');
  const config = await readMailAiConfig();
  if (!config.enabled || !config.apiKey) throw new MailAiError('Analysedienst ist nicht aktiviert.');
  const input = text.slice(0, MAX_TEXT);
  return toPiiEntities(input, await callMailAi(config, '/pii', { text: input }, timeoutMs));
}

/** Nie werfend: Ohne Dienst bleibt es bei der Regelerkennung. */
export async function detectPii(text: string, timeoutMs = 20_000): Promise<ExtractedEntity[]> {
  if (!text.trim() || localAiOff()) return [];
  try {
    const config = await readMailAiConfig();
    if (!config.enabled || !config.apiKey) return [];
    return await detectPiiStrict(text, timeoutMs);
  } catch (error) {
    // Keine Mailinhalte protokollieren.
    console.warn(`[mail-ai] Modellerkennung übersprungen: ${error instanceof Error ? error.message : 'unbekannt'}`);
    return [];
  }
}
