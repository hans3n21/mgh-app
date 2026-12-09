'use client';

import { useCallback, useEffect, useState } from 'react';
import PackenListeClient from './PackenListeClient';
import PacklisteClient from './PacklisteClient';
import { useMediaQuery } from './useMediaQuery';

/**
 * Packen: am Handy nur die Liste (Antippen oeffnet die Packliste),
 * ab Tablet-Breite (auch hochkant, 768 px) links die Liste und rechts die
 * gewaehlte Packliste.
 */
export default function PackenBereich() {
  const twoColumns = useMediaQuery('(min-width: 768px)');
  const [selected, setSelected] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [firstId, setFirstId] = useState<number | null>(null);

  // Zwei Spalten (auch nach dem Drehen des Tablets): rechts gleich die erste Bestellung zeigen.
  useEffect(() => {
    if (twoColumns && firstId) setSelected((cur) => cur ?? firstId);
  }, [twoColumns, firstId]);

  useEffect(() => {
    const id = Number(new URLSearchParams(window.location.search).get('id'));
    if (id > 0) setSelected(id);
  }, []);

  const select = useCallback((id: number) => {
    setSelected(id);
    window.history.replaceState(null, '', `/app/lager?id=${id}`);
  }, []);

  return (
    <div className="md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:items-start md:gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-6">
      <PackenListeClient
        selectedId={twoColumns ? selected : null}
        onSelect={twoColumns ? select : undefined}
        onLoaded={(orders) => setFirstId((orders.find((o) => !o.waiting) ?? orders[0])?.id ?? null)}
        refreshKey={refreshKey}
      />
      {twoColumns && (
        // Hoehe: ungescrollt beginnt die Spalte ~9 rem unter der Oberkante (Kopf + Reiter);
        // unter lg liegt unten zusaetzlich die Navigationsleiste (84 px).
        <div className="sticky top-4 max-h-[calc(100dvh-9.5rem-84px)] overflow-y-auto lg:max-h-[calc(100dvh-9.5rem)] rounded-2xl border border-slate-800 bg-slate-950 px-3">
          {selected ? (
            <PacklisteClient key={selected} orderId={selected} embedded onChanged={() => setRefreshKey((k) => k + 1)} />
          ) : (
            <p className="p-8 text-center text-sm text-slate-500">Links eine Bestellung wählen.</p>
          )}
        </div>
      )}
    </div>
  );
}
