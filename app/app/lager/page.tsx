import LagerTabs from '@/components/lager/LagerTabs';
import PackenListeClient from '@/components/lager/PackenListeClient';

export const metadata = { title: 'Lager · Packen' };

export default function PackenPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <LagerTabs />
      <PackenListeClient />
    </div>
  );
}
