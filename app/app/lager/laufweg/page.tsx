import LagerTabs from '@/components/lager/LagerTabs';
import LaufwegClient from '@/components/lager/LaufwegClient';

export const metadata = { title: 'Lager · Laufweg' };

export default function LaufwegPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <LagerTabs />
      <LaufwegClient />
    </div>
  );
}
