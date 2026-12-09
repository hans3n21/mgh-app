'use client';

import type { LaufwegItem, StationItem } from '@/lib/shop/laufweg';

/**
 * Grundriss des Lagers: Regale als U (links, hinten, rechts) und der Turm in
 * der Mitte. Die Nummern folgen dem Laufweg, die Namen den Stationen.
 * Antippen springt zur Station in der Liste darunter.
 */
const PLACES: Record<string, string> = {
  links: 'left-2 top-12 bottom-2 w-[24%]',
  hinten: 'left-2 right-2 top-2 h-9',
  rechts: 'right-2 top-12 bottom-2 w-[24%]',
  turm: 'left-1/2 top-[62%] h-11 w-[30%] -translate-x-1/2 -translate-y-1/2',
};

export default function LagerPlan({ items, onPick }: { items: LaufwegItem[]; onPick: (stationId: string) => void }) {
  const stations = items.filter((i): i is StationItem => i.t === 's');
  const count = new Map<string, number>();
  let cur: string | null = null;
  for (const it of items) {
    if (it.t === 's') cur = it.id;
    else if (cur) count.set(cur, (count.get(cur) || 0) + 1);
  }
  const onPlan = stations.filter((s) => PLACES[s.id]);
  // Stationen ohne festen Platz im Grundriss (selbst angelegte) stehen darunter.
  const others = stations.filter((s) => !PLACES[s.id] && !s.ignore);

  const box = (s: StationItem, cls: string) => {
    const n = stations.findIndex((x) => x.id === s.id) + 1;
    const tower = s.id === 'turm';
    return (
      <button
        key={s.id}
        type="button"
        onClick={() => onPick(s.id)}
        aria-label={`Station ${n}: ${s.name}, ${count.get(s.id) || 0} Kategorien`}
        className={`flex items-center justify-center gap-1.5 rounded-lg px-1 text-xs font-bold active:opacity-80 ${cls} ${
          tower ? 'bg-sky-300 text-sky-950' : 'bg-amber-300 text-amber-950'
        }`}
      >
        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-black/15 px-1">{n}</span>
        <span className="truncate">{s.name.replace(/\s*\(Mitte\)$/, '')}</span>
      </button>
    );
  };

  return (
    <div className="mb-4">
      <div className="relative h-36 rounded-2xl border border-slate-800 bg-slate-900">
        {onPlan.map((s) => box(s, `absolute ${PLACES[s.id]}`))}
      </div>
      {others.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {others.map((s) => box(s, 'min-h-9 px-3'))}
        </div>
      )}
    </div>
  );
}
