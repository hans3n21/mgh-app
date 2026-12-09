import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LaufwegConflict, loadLaufweg, saveLaufweg } from '../laufweg-store';
import { defaultLaufweg, putCategory } from '../laufweg';

// Nachgebaute Datenbank (vi.mock wird vor die Imports gezogen): der echte Laufweg wird nie angefasst.
const rows = new Map<string, string>();
vi.mock('@/lib/prisma', () => ({
  prisma: {
    systemSetting: {
      findUnique: async ({ where }: { where: { key: string } }) => (rows.has(where.key) ? { key: where.key, value: rows.get(where.key)! } : null),
      create: async ({ data }: { data: { key: string; value: string } }) => {
        if (rows.has(data.key)) throw new Error('unique');
        rows.set(data.key, data.value);
      },
      upsert: async ({ where, create }: { where: { key: string }; create: { value: string } }) => void rows.set(where.key, create.value),
      updateMany: async ({ where, data }: { where: { key: string; value: string }; data: { value: string } }) => {
        if (rows.get(where.key) !== where.value) return { count: 0 };
        rows.set(where.key, data.value);
        return { count: 1 };
      },
    },
  },
}));


describe('saveLaufweg mit base', () => {
  beforeEach(() => rows.clear());

  it('speichert, wenn niemand dazwischen gespeichert hat', async () => {
    const first = await saveLaufweg(putCategory(defaultLaufweg(), 5, 'links'), '');
    const second = await saveLaufweg(putCategory(first, 6, 'rechts'), first.updatedAt);
    expect((await loadLaufweg()).items.filter((i) => i.t === 'c')).toHaveLength(2);
    expect(second.updatedAt).toBeTruthy();
  });

  it('ueberschreibt nicht den Stand einer anderen Person', async () => {
    const start = await saveLaufweg(defaultLaufweg(), '');
    await new Promise((r) => setTimeout(r, 2));
    const kollegin = await saveLaufweg(putCategory(start, 7, 'hinten'), start.updatedAt); // sortiert gerade
    await expect(saveLaufweg(putCategory(start, 8, 'links'), start.updatedAt)).rejects.toBeInstanceOf(LaufwegConflict);
    const now = await loadLaufweg();
    expect(now.updatedAt).toBe(kollegin.updatedAt);
    expect(now.items.some((i) => i.t === 'c' && i.id === 7)).toBe(true);
    expect(now.items.some((i) => i.t === 'c' && i.id === 8)).toBe(false);
  });

  it('ohne base (aeltere App) wie frueher', async () => {
    await saveLaufweg(defaultLaufweg(), '');
    await saveLaufweg(putCategory(defaultLaufweg(), 9, 'links'));
    expect((await loadLaufweg()).items.some((i) => i.t === 'c' && i.id === 9)).toBe(true);
  });
});
