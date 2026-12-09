'use client';

import CountryBadge from './CountryBadge';
import { isAbroad } from '@/lib/shop/country';
import { useState } from 'react';
import { suggestStreet } from '@/lib/shop/address';
import type { PackAddress, PackOrder } from '@/lib/shop/types';

interface Props {
  order: PackOrder;
  onSaved: (order: PackOrder) => void;
}

const FIELDS: { key: keyof PackAddress; label: string; wide?: boolean; inputMode?: 'numeric' }[] = [
  { key: 'first_name', label: 'Vorname' },
  { key: 'last_name', label: 'Nachname' },
  { key: 'company', label: 'Firma', wide: true },
  { key: 'address_1', label: 'Straße und Hausnummer', wide: true },
  { key: 'address_2', label: 'Adresszusatz', wide: true },
  { key: 'postcode', label: 'PLZ' },
  { key: 'city', label: 'Ort' },
];

/** Lieferadresse oben in der Packliste; antippen zum Korrigieren. */
export default function AddressBlock({ order, onSaved }: Props) {
  const original = order.address;
  const suggestion = original ? suggestStreet(original.address_1, original.country) : null;
  const [form, setForm] = useState<PackAddress | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startEdit = () => {
    if (!original) return;
    setError(null);
    setForm({ ...original, address_1: suggestion ?? original.address_1 });
  };

  const save = async () => {
    if (!form) return;
    setSaving(true);
    setError(null);
    try {
      const r = await fetch(`/api/shop/orders/${order.id}/address`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Speichern fehlgeschlagen');
      setForm(null);
      onSaved(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (form && original) {
    const changed = (Object.keys(form) as (keyof PackAddress)[]).some((k) => form[k].trim() !== original[k]);
    return (
      <div className="mt-2 flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          {FIELDS.map((f) => (
            <label key={f.key} className={`flex flex-col gap-0.5 ${f.wide ? 'col-span-2' : ''}`}>
              <span className="text-[11px] text-slate-400">{f.label}</span>
              <input
                value={form[f.key]}
                onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                autoComplete="off"
                className={`min-h-11 rounded-lg border bg-slate-950 px-3 text-base text-slate-100 outline-none focus:border-sky-500 ${
                  form[f.key] !== original[f.key] ? 'border-sky-600' : 'border-slate-700'
                }`}
              />
              {f.key === 'address_1' && suggestion && (
                <span className="text-[11px] text-slate-400">
                  {form.address_1 === suggestion ? 'Straße ausgeschrieben. ' : ''}Kunde schrieb: „{original.address_1}“
                  {form.address_1 !== original.address_1 && (
                    <button type="button" onClick={() => setForm({ ...form, address_1: original.address_1 })} className="ml-2 text-sky-400 underline">
                      zurück
                    </button>
                  )}
                </span>
              )}
            </label>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">Ändert die Lieferadresse der Bestellung im Shop. Das Label nimmt danach die neue Adresse.</p>
        {error && <p className="text-sm text-red-300">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={() => setForm(null)} disabled={saving} className="min-h-11 rounded-xl px-4 text-sm text-slate-400">
            Abbrechen
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving || !changed}
            className="min-h-11 flex-1 rounded-xl bg-sky-600 text-sm font-semibold text-white disabled:opacity-50"
          >
            {saving ? 'Speichert …' : changed ? 'Adresse im Shop speichern' : 'Nichts geändert'}
          </button>
        </div>
      </div>
    );
  }

  const name = order.shipping.name || order.shipping.company || 'Ohne Namen';
  const body = (
    <>
      <h1 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-2xl font-bold text-slate-50">
        {name}
        {isAbroad(order.shipping.country) && <CountryBadge code={order.shipping.country} />}
      </h1>
      <p className="mt-1 text-sm leading-relaxed text-slate-300">
        {order.shipping.company && order.shipping.name && (
          <>
            {order.shipping.company}
            <br />
          </>
        )}
        {order.shipping.lines.map((l, i) => (
          <span key={i}>
            {l}
            <br />
          </span>
        ))}
      </p>
    </>
  );

  if (!original) return body;

  return (
    <button type="button" onClick={startEdit} className="block w-full rounded-lg text-left active:bg-slate-800" aria-label="Lieferadresse bearbeiten">
      {body}
      {suggestion ? (
        <span className="mt-1 inline-block rounded-md bg-amber-300 px-2 py-0.5 text-xs font-semibold text-amber-950">
          Straße abgekürzt – antippen zum Ausschreiben
        </span>
      ) : (
        <span className="mt-0.5 inline-block text-xs text-slate-500">✎ Adresse ändern</span>
      )}
    </button>
  );
}
