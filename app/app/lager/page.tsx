import LagerTabs from '@/components/lager/LagerTabs';
import PackenBereich from '@/components/lager/PackenBereich';

export const metadata = { title: 'Lager · Packen' };

export default function PackenPage() {
  return (
    <div className="mx-auto max-w-2xl lg:max-w-6xl">
      <div className="lg:max-w-2xl">
        <LagerTabs />
      </div>
      <PackenBereich />
    </div>
  );
}
