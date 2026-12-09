'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/app/lager', label: 'Packen' },
  { href: '/app/lager/inventur', label: 'Inventur' },
  { href: '/app/lager/laufweg', label: 'Laufweg' },
  { href: '/app/lager/einkauf', label: 'Einkauf' },
];

export default function LagerTabs() {
  const pathname = usePathname();
  return (
    <nav className="mb-3 grid grid-cols-4 gap-1 rounded-xl bg-slate-900 p-1" aria-label="Lager">
      {TABS.map((t) => {
        const active = t.href === '/app/lager' ? pathname === t.href || !!pathname?.startsWith('/app/lager/packen') : pathname === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? 'page' : undefined}
            className={`flex min-h-11 items-center justify-center rounded-lg text-sm font-semibold ${
              active ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
