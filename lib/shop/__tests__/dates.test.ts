import { describe, expect, it } from 'vitest';
import { daysAgo, relativeDay } from '../dates';

const now = new Date(2026, 11, 9, 8, 30); // 09.12.2026, 08:30

describe('relativeDay', () => {
  it('zaehlt Kalendertage, nicht 24-Stunden-Bloecke', () => {
    expect(relativeDay('2026-12-09T00:05:00', now)).toBe('heute');
    expect(relativeDay('2026-12-08T23:50:00', now)).toBe('gestern');
    expect(daysAgo('2026-12-08T23:50:00', now)).toBe(1);
  });
  it('bis 7 Tage relativ, danach Datum', () => {
    expect(relativeDay('2026-12-06T12:00:00', now)).toBe('vor 3 Tagen');
    expect(relativeDay('2026-12-02T12:00:00', now)).toBe('vor 7 Tagen');
    expect(relativeDay('2026-12-01T12:00:00', now)).toBe('01.12.');
  });
  it('anderes Jahr mit Jahreszahl', () => {
    expect(relativeDay('2025-11-30T12:00:00', now)).toBe('30.11.2025');
  });
});
