import type { PackOrder, PackOrderSummary } from '@/lib/shop/types';

// Zuletzt geladene Bestellungen im Speicher des Browsers (nur solange die App
// offen ist, nichts wird auf dem Geraet abgelegt). Beim Hin- und Herwechseln
// ist so sofort etwas zu sehen, aufgefrischt wird im Hintergrund.
export const packCache = {
  list: null as PackOrderSummary[] | null,
  listAt: 0,
  orders: new Map<number, PackOrder>(),
};
