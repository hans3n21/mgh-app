import { countryName } from '@/lib/shop/country';

/** Lieferland als auffaelliges Schild (nur fuers Ausland verwendet): Zoll, internationales Label. */
export default function CountryBadge({ code }: { code: string }) {
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-md bg-violet-300 px-1.5 py-0.5 text-xs font-bold text-violet-950"
      title={`Lieferung nach ${countryName(code)}`}
    >
      <span className="rounded bg-violet-950/15 px-1 font-mono">{code.toUpperCase()}</span>
      {countryName(code)}
    </span>
  );
}
