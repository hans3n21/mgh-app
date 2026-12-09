'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { optimizedImageUrl } from './useShopData';

/** Produktbild bildschirmfuellend; antippen oder Esc schliesst. */
export default function ImageViewer({ src, title, subtitle, onClose }: { src: string; title: string; subtitle?: string; onClose: () => void }) {
  const closeRef = useRef(onClose);
  const [big, setBig] = useState(true);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, []);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 bg-black/90 p-4"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={big ? optimizedImageUrl(src, 1200) : src}
        onError={() => setBig(false)}
        alt={title}
        className="max-h-[78vh] max-w-full rounded-lg bg-white object-contain" />
      <div className="max-w-xl text-center">
        <div className="text-base font-semibold text-white">{title}</div>
        {subtitle && <div className="text-sm text-slate-400">{subtitle}</div>}
      </div>
      <button type="button" onClick={onClose} className="min-h-11 rounded-xl bg-slate-800 px-6 text-sm font-semibold text-slate-100">
        Schließen
      </button>
    </div>,
    document.body,
  );
}
