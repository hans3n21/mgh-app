'use client';

import { useCallback, useEffect, useState } from 'react';
import PackenListeClient from './PackenListeClient';
import PacklisteClient from './PacklisteClient';
import { useMediaQuery } from './useMediaQuery';

/**
 * Packen: am Handy nur die Liste (Antippen oeffnet die Packliste),
 * am Desktop links die Liste und rechts die gewaehlte Packliste.
 */
export default function PackenBereich() {
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const [selected, setSelected] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const id = Number(new URLSearchParams(window.location.search).get('id'));
    if (id > 0) setSelected(id);
  }, []);

  const select = useCallback((id: number) => {
    setSelected(id);
    window.history.replaceState(null, '', `/app/lager?id=${id}`);
  }, []);

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-6">
      <PackenListeClient
        selectedId={isDesktop ? selected : null}
        onSelect={isDesktop ? select : undefined}
        onLoaded={(orders) => {
          if (isDesktop && orders[0]) setSelected((cur) => cur ?? orders[0].id);
        }}
        refreshKey={refreshKey}
      />
      {isDesktop && (
        <div className="sticky top-4 max-h-[calc(100vh-2rem)] overflow-y-auto rounded-2xl border border-slate-800 bg-slate-950 px-3">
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
