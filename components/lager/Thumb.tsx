'use client';

import { useState } from 'react';
import { thumbUrl } from './useShopData';

/** Produktbild: erst die kleine Vorschau des Shops, sonst das Original, sonst eine leere Flaeche. */
export default function Thumb({ src, alt = '', size = 48 }: { src: string | null; alt?: string; size?: number }) {
  const [step, setStep] = useState(0);
  const style = { width: size, height: size };
  if (!src || step === 2) {
    return <div style={style} className="shrink-0 rounded-lg bg-slate-800" aria-hidden="true" />;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={step === 0 ? thumbUrl(src)! : src}
      alt={alt}
      loading="lazy"
      onError={() => setStep((s) => s + 1)}
      style={style}
      className="shrink-0 rounded-lg bg-slate-800 object-cover"
    />
  );
}
