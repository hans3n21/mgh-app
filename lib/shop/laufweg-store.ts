import { prisma } from '@/lib/prisma';
import { defaultLaufweg, laufwegSchema, normalizeLaufweg, type Laufweg } from './laufweg';

// Liegt in SystemSetting: eine kleine JSON-Liste, keine eigene Tabelle noetig.
const KEY = 'shop:laufweg';

export async function loadLaufweg(): Promise<Laufweg> {
  const row = await prisma.systemSetting.findUnique({ where: { key: KEY } });
  if (!row) return defaultLaufweg();
  try {
    const parsed = laufwegSchema.safeParse(JSON.parse(row.value));
    return parsed.success ? normalizeLaufweg(parsed.data) : defaultLaufweg();
  } catch {
    return defaultLaufweg();
  }
}

export async function saveLaufweg(lw: Laufweg): Promise<Laufweg> {
  const clean = { ...normalizeLaufweg(lw), updatedAt: new Date().toISOString() };
  const value = JSON.stringify(clean);
  await prisma.systemSetting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
  return clean;
}
