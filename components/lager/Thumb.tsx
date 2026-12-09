'use client';

import { useState } from 'react';
import ImageViewer from './ImageViewer';
import { optimizedImageUrl } from './useShopData';

interface Props {
  src: string | null;
  alt?: string;
  size?: number;
  /** Antippen zeigt das Bild gross (mit dieser Beschriftung). */
  zoom?: { title: string; subtitle?: string };
}

/** Produktbild: verkleinert von der App, sonst das Original, sonst eine leere Flaeche. */
export default function Thumb({ src, alt = '', size = 48, zoom }: Props) {
  const [step, setStep] = useState(0);
  const [open, setOpen] = useState(false);
  const style = { width: size, height: size };
  if (!src || step === 2) {
    return <div style={style} className="shrink-0 rounded-lg bg-slate-800" aria-hidden="true" />;
  }
  const img = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={step === 0 ? optimizedImageUrl(src, size > 64 ? 256 : size > 48 ? 128 : 96) : src}
      decoding="async"
      alt={alt}
      loading="lazy"
      onError={() => setStep((s) => s + 1)}
      style={style}
      className="shrink-0 rounded-lg bg-slate-800 object-cover"
    />
  );
  if (!zoom) return img;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Bild groß anzeigen: ${zoom.title}`}
        className="relative shrink-0 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
      >
        {img}
        <span className="absolute bottom-0.5 right-0.5 rounded bg-black/60 px-1 text-[10px] leading-4 text-white" aria-hidden="true">
          ⤢
        </span>
      </button>
      {open && <ImageViewer src={src} title={zoom.title} subtitle={zoom.subtitle} onClose={() => setOpen(false)} />}
    </>
  );
}
