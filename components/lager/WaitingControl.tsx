'use client';

import { useState } from 'react';
import { relativeDay } from '@/lib/shop/dates';
import type { WaitingNote } from '@/lib/shop/types';

interface Props {
  orderId: number;
  waiting: WaitingNote | null;
  /** Vorschlaege zum Antippen, z. B. noch nicht abgehakte Teile. */
  suggestions: string[];
  onSaved: (waiting: WaitingNote | null) => void;
}

/** "Wartet auf ..." einer Bestellung: sieht man in der Liste der offenen Bestellungen. */
export default function WaitingControl({ orderId, waiting, suggestions, onSaved }: Props) {
  const [text, setText] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (value: string) => {
    setSaving(true);
    setError(null);
    try {
      const r = await fetch(`/api/shop/orders/${orderId}/waiting`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: value }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Nicht gespeichert');
      setText(null);
      onSaved(data.waiting);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (text !== null) {
    const unique = Array.from(new Set(suggestions)).slice(0, 6);
    return (
      <div className="mt-3 flex flex-col gap-2 rounded-xl border border-amber-700/60 bg-slate-950 p-2">
        <label className="flex flex-col gap-1">
          <span className="px-1 text-xs font-semibold text-amber-300">Wartet auf …</span>
          <input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && text.trim() && save(text)}
            placeholder="z. B. Poti 500k, kommt Freitag"
            maxLength={300}
            className="min-h-11 rounded-lg border border-slate-700 bg-slate-900 px-3 text-base text-slate-100 outline-none focus:border-amber-500"
          />
        </label>
        {unique.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {unique.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setText((t) => (t && t.trim() ? `${t.trim()}, ${s}` : s))}
                className="min-h-9 max-w-full truncate rounded-lg border border-slate-700 bg-slate-800 px-2.5 text-xs text-slate-200"
              >
                + {s}
              </button>
            ))}
          </div>
        )}
        {error && <p className="px-1 text-sm text-red-300">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={() => setText(null)} disabled={saving} className="min-h-11 rounded-xl px-4 text-sm text-slate-400">
            Abbrechen
          </button>
          <button
            type="button"
            onClick={() => save(text)}
            disabled={saving || !text.trim()}
            className="min-h-11 flex-1 rounded-xl bg-amber-300 text-sm font-semibold text-amber-950 disabled:opacity-50"
          >
            {saving ? 'Speichert …' : 'Speichern'}
          </button>
        </div>
      </div>
    );
  }

  if (waiting) {
    return (
      <div className="mt-3 flex items-start gap-2 rounded-lg bg-amber-300 px-3 py-2 text-amber-950">
        <div className="min-w-0 flex-1 text-sm">
          <span className="font-semibold">Wartet auf:</span> {waiting.text}
          <div className="text-xs text-amber-900">
            seit {relativeDay(waiting.since)}
            {waiting.by ? ` · ${waiting.by}` : ''}
          </div>
        </div>
        <button type="button" onClick={() => setText(waiting.text)} className="min-h-9 shrink-0 rounded-md px-2 text-xs font-semibold underline">
          ändern
        </button>
        <button
          type="button"
          onClick={() => save('')}
          disabled={saving}
          className="min-h-9 shrink-0 rounded-md bg-amber-950 px-2.5 text-xs font-semibold text-amber-100 disabled:opacity-50"
        >
          {saving ? '…' : 'ist da ✓'}
        </button>
      </div>
    );
  }

  return (
    <button type="button" onClick={() => setText('')} className="mt-2 min-h-9 text-xs text-slate-400 underline-offset-2 hover:underline">
      ⏳ Wartet auf etwas?
    </button>
  );
}
