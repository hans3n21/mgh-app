// Laendername auf Deutsch aus dem ISO-Code (SI -> Slowenien). Laeuft im Server und im Browser.
let names: Intl.DisplayNames | null = null;

export function countryName(code: string | null | undefined): string {
  if (!code) return '';
  try {
    names ??= new Intl.DisplayNames(['de'], { type: 'region' });
    return names.of(code.toUpperCase()) || code;
  } catch {
    return code;
  }
}

/** Alles ausser Deutschland braucht beim Packen Aufmerksamkeit (Zoll, internationales Label). */
export function isAbroad(code: string | null | undefined): boolean {
  return !!code && code.toUpperCase() !== 'DE';
}
