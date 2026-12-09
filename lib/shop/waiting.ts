// "Wartet auf ..." je Shop-Bestellung (z. B. ein fehlendes Teil). Liegt nur in
// der App-Datenbank (SystemSetting, eine Zeile je Bestellung), im Shop wird
// dafuer nichts geaendert.
import { prisma } from '@/lib/prisma';
import type { WaitingNote } from './types';

const PREFIX = 'shop:wartet:';

export async function loadWaitingNotes(): Promise<Map<number, WaitingNote>> {
  const rows = await prisma.systemSetting.findMany({ where: { key: { startsWith: PREFIX } } });
  const map = new Map<number, WaitingNote>();
  for (const row of rows) {
    try {
      const note = JSON.parse(row.value) as WaitingNote;
      if (note?.text) map.set(Number(row.key.slice(PREFIX.length)), note);
    } catch {}
  }
  return map;
}

export async function loadWaitingNote(orderId: number): Promise<WaitingNote | null> {
  const row = await prisma.systemSetting.findUnique({ where: { key: PREFIX + orderId } });
  if (!row) return null;
  try {
    return JSON.parse(row.value) as WaitingNote;
  } catch {
    return null;
  }
}

/** Setzt den Hinweis; leerer Text entfernt ihn. "seit" bleibt beim Aendern des Textes erhalten. */
export async function saveWaitingNote(orderId: number, text: string, by: string | null): Promise<WaitingNote | null> {
  const key = PREFIX + orderId;
  const clean = text.trim().slice(0, 300);
  if (!clean) {
    await prisma.systemSetting.deleteMany({ where: { key } });
    return null;
  }
  const old = await loadWaitingNote(orderId);
  const note: WaitingNote = { text: clean, since: old?.since ?? new Date().toISOString(), by };
  const value = JSON.stringify(note);
  await prisma.systemSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
  return note;
}
