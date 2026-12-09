'use client';

interface Props {
  /** null = Bestand wird im Shop (noch) nicht gefuehrt. */
  value: number | null;
  changed: boolean;
  onChange: (n: number) => void;
  label: string;
}

/** − [Zahl] + fuer den Bestand. Grosse Flaechen, damit es am Handy mit dem Daumen geht. */
// Ein nicht gefuehrter Bestand zeigt "–" statt einer roten 0: sonst sieht er aus wie "leer".
export default function StockStepper({ value, changed, onChange, label }: Props) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <button
        type="button"
        onClick={() => onChange(Math.max(0, (value ?? 1) - 1))}
        aria-label={`${label}: Bestand verringern`}
        className="h-10 w-10 rounded-lg border border-slate-700 bg-slate-800 text-lg text-slate-100 active:bg-slate-700"
      >
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        value={value ?? ''}
        placeholder="–"
        onChange={(e) => {
          const n = parseInt(e.target.value, 10);
          onChange(Number.isFinite(n) && n >= 0 ? n : 0);
        }}
        onFocus={(e) => e.target.select()}
        aria-label={`${label}: Bestand`}
        className={`h-10 w-14 rounded-lg border bg-slate-950 text-center text-base font-bold ${
          changed ? 'border-sky-500 text-sky-300' : value === 0 ? 'border-slate-700 text-red-400' : 'border-slate-700 text-slate-100'
        }`}
      />
      <button
        type="button"
        onClick={() => onChange((value ?? 0) + 1)}
        aria-label={`${label}: Bestand erhöhen`}
        className="h-10 w-10 rounded-lg border border-slate-700 bg-slate-800 text-lg text-slate-100 active:bg-slate-700"
      >
        +
      </button>
    </div>
  );
}
