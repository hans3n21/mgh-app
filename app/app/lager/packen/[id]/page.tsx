import PacklisteClient from '@/components/lager/PacklisteClient';

export const metadata = { title: 'Lager · Packliste' };

export default async function PacklistePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="mx-auto max-w-2xl">
      <PacklisteClient orderId={Number(id)} />
    </div>
  );
}
