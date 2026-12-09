import { prisma } from '@/lib/prisma';
import { defaultLaufweg, laufwegSchema, normalizeLaufweg, type Laufweg } from './laufweg';

// Liegt in SystemSetting: eine kleine JSON-Liste, keine eigene Tabelle noetig.
const KEY = 'shop:laufweg';

function parse(value: string | undefined | null): Laufweg | null {
  if (!value) return null;
  try {
    const parsed = laufwegSchema.safeParse(JSON.parse(value));
    return parsed.success ? normalizeLaufweg(parsed.data) : null;
  } catch {
    return null;
  }
}

export async function loadLaufweg(): Promise<Laufweg> {
  const row = await prisma.systemSetting.findUnique({ where: { key: KEY } });
  return parse(row?.value) ?? defaultLaufweg();
}

/** Jemand anderes hat den Laufweg seit dem Laden gespeichert. */
export class LaufwegConflict extends Error {
  constructor(public current: Laufweg) {
    super('Der Laufweg wurde inzwischen woanders geändert.');
  }
}

/**
 * Speichert den Laufweg. Mit base (updatedAt des Stands, von dem die Aenderung
 * ausgeht; '' = noch nie gespeichert) nur, wenn seitdem niemand anderes
 * gespeichert hat; sonst LaufwegConflict. So ueberschreibt ein Geraet mit
 * altem Stand nicht die Sortierung, die gerade jemand anderes macht.
 * Ohne base (aeltere App-Versionen) wird wie frueher einfach gespeichert.
 */
export async function saveLaufweg(lw: Laufweg, base?: string): Promise<Laufweg> {
  const clean = { ...normalizeLaufweg(lw), updatedAt: new Date().toISOString() };
  const value = JSON.stringify(clean);
  if (base === undefined) {
    await prisma.systemSetting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
    return clean;
  }
  const row = await prisma.systemSetting.findUnique({ where: { key: KEY } });
  const currentAt = row ? (parse(row.value)?.updatedAt ?? '') : '';
  if (currentAt !== base) throw new LaufwegConflict(await loadLaufweg());
  if (!row) {
    try {
      await prisma.systemSetting.create({ data: { key: KEY, value } });
    } catch {
      throw new LaufwegConflict(await loadLaufweg()); // gleichzeitig angelegt
    }
    return clean;
  }
  // Nur ersetzen, wenn der gespeicherte Text noch genau der gelesene ist.
  const res = await prisma.systemSetting.updateMany({ where: { key: KEY, value: row.value }, data: { value } });
  if (res.count === 0) throw new LaufwegConflict(await loadLaufweg());
  return clean;
}
