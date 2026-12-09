// Bestelldatum fuer Menschen: heute, gestern, vor N Tagen (bis 7), sonst Datum.

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Ganze Kalendertage zwischen date und now (0 = heute). */
export function daysAgo(iso: string, now = new Date()): number {
  return Math.round((startOfDay(now) - startOfDay(new Date(iso))) / 86_400_000);
}

export function relativeDay(iso: string, now = new Date()): string {
  const days = daysAgo(iso, now);
  if (days <= 0) return 'heute';
  if (days === 1) return 'gestern';
  if (days <= 7) return `vor ${days} Tagen`;
  const d = new Date(iso);
  return d.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' as const } : {}),
  });
}
