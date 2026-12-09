import { ORDER_STATUS_LABEL } from '@/lib/shop/types';

const COLORS: Record<string, string> = {
  processing: 'bg-sky-900/60 text-sky-200 ring-sky-700',
  'on-hold': 'bg-amber-900/50 text-amber-200 ring-amber-700',
  pending: 'bg-slate-800 text-slate-300 ring-slate-600',
  completed: 'bg-emerald-900/50 text-emerald-200 ring-emerald-700',
};

/** Bestellstatus aus dem Shop als kleines Schild. */
export default function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${COLORS[status] || 'bg-red-950 text-red-200 ring-red-800'}`}>
      {ORDER_STATUS_LABEL[status] || status}
    </span>
  );
}
