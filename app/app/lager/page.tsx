import LagerTabs from '@/components/lager/LagerTabs';
import InventurClient from '@/components/lager/InventurClient';

export const metadata = { title: 'Lager · Inventur' };

export default function LagerPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <LagerTabs />
      <InventurClient />
    </div>
  );
}
