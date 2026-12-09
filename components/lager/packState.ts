// Abgehakte Positionen einer Packliste. Bewusst nur auf dem Geraet (localStorage):
// Gepackt wird an einem Handy, und mit dem Label wird die Bestellung im Shop
// ohnehin abgeschlossen.

const key = (orderId: number) => `lager:packen:${orderId}`;

export function readPicked(orderId: number): Record<number, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(window.localStorage.getItem(key(orderId)) || '{}');
  } catch {
    return {};
  }
}

export function writePicked(orderId: number, picked: Record<number, boolean>) {
  try {
    const clean = Object.fromEntries(Object.entries(picked).filter(([, v]) => v));
    if (Object.keys(clean).length) window.localStorage.setItem(key(orderId), JSON.stringify(clean));
    else window.localStorage.removeItem(key(orderId));
  } catch {}
}
