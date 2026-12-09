'use client';

import { useCallback, useEffect, useState } from 'react';
import { ORDER_STATUS_LABEL, type LabelInfo } from '@/lib/shop/types';

interface Props {
  orderId: number;
  orderStatus: string;
  openCount: number;
  adminUrl: string;
  /** Label erstellt: Bestellung und Liste neu laden. */
  onCreated?: () => void;
}

const PRESETS = [0.5, 1, 2];

const kg = (n: number) => `${n.toLocaleString('de-DE', { maximumFractionDigits: 2 })} kg`;

/** Gewicht aus dem Shop (in seiner Einheit) in kg und zurueck. */
function toKg(value: number, unit?: string) {
  return unit === 'g' ? value / 1000 : unit === 'lbs' ? value * 0.4536 : unit === 'oz' ? value * 0.02835 : value;
}
function fromKg(value: number, unit?: string) {
  return unit === 'g' ? value * 1000 : unit === 'lbs' ? value / 0.4536 : unit === 'oz' ? value / 0.02835 : value;
}

function defaultWeight(calcKg: number): number | null {
  if (!(calcKg > 0)) return null;
  for (const p of PRESETS) if (calcKg <= p) return p;
  return Math.ceil(calcKg * 10) / 10;
}

export default function LabelPanel({ orderId, orderStatus, openCount, adminUrl, onCreated }: Props) {
  const [info, setInfo] = useState<LabelInfo | null>(null);
  const [open, setOpen] = useState(false);
  const [product, setProduct] = useState('');
  const [weight, setWeight] = useState<number | null>(null);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState<'create' | 'print' | null>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/shop/orders/${orderId}/label`, { cache: 'no-store' });
      const data: LabelInfo = await r.json();
      setInfo(data);
      if (data.products?.length) {
        setProduct((cur) => cur || (data.products!.some((p) => p.id === data.product) ? data.product! : data.products![0].id));
      }
      const calc = defaultWeight(toKg(data.weight ?? 0, data.weightUnit));
      setWeight((cur) => cur ?? calc);
      if (calc !== null && !PRESETS.includes(calc)) setCustom((cur) => cur || String(calc).replace('.', ','));
    } catch {
      setInfo({ available: true, printer: null, error: 'App nicht erreichbar' });
    }
  }, [orderId]);

  useEffect(() => {
    load();
  }, [load]);

  const create = async () => {
    if (!weight || !product) return;
    setBusy('create');
    setMessage(null);
    try {
      const r = await fetch(`/api/shop/orders/${orderId}/label`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product, weight: Math.round(fromKg(weight, info?.weightUnit) * 1000) / 1000, print: true }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Label konnte nicht erstellt werden');
      setInfo((cur) => ({ ...cur, ...data, printer: cur?.printer ?? null }));
      setOpen(false);
      if (data.printed) setMessage({ type: 'ok', text: 'Label erstellt und gedruckt.' });
      else if (data.printError) setMessage({ type: 'error', text: `Label erstellt, aber nicht gedruckt: ${data.printError}` });
      else setMessage({ type: 'ok', text: data.created === false ? 'Label gab es schon.' : 'Label erstellt.' });
      onCreated?.();
    } catch (e) {
      setMessage({ type: 'error', text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const reprint = async () => {
    setBusy('print');
    setMessage(null);
    try {
      const r = await fetch(`/api/shop/orders/${orderId}/label/print`, { method: 'POST' });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Drucken fehlgeschlagen');
      setMessage({ type: 'ok', text: 'Label gedruckt.' });
    } catch (e) {
      setMessage({ type: 'error', text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const msg = message && (
    <p className={`px-1 pb-2 text-sm ${message.type === 'ok' ? 'text-emerald-300' : 'text-red-300'}`} role="status">
      {message.text}
    </p>
  );

  // Noch nicht geladen
  if (!info) {
    return <div className="flex min-h-12 items-center justify-center text-sm text-slate-500">Label wird geprüft …</div>;
  }

  // Shop-Zusatz fehlt oder Shop-Fehler: Weg ueber das Shop-Backend
  if (!info.available || (info.error && !info.products)) {
    return (
      <div>
        {info.error && <p className="px-1 pb-2 text-sm text-red-300">Label-Stand nicht lesbar: {info.error}</p>}
        <a
          href={adminUrl}
          target="_blank"
          rel="noreferrer"
          className={`flex min-h-12 items-center justify-center rounded-xl text-base font-semibold ${
            openCount === 0 ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-300'
          }`}
        >
          {openCount === 0 ? 'Alles drin – Label im Shop erstellen' : `Noch ${openCount} – Bestellung im Shop öffnen`}
        </a>
        {!info.available && <p className="px-1 pt-1 text-center text-[11px] text-slate-500">Label direkt aus der App: Shop-Zusatz noch nicht eingebaut.</p>}
      </div>
    );
  }

  // Label gibt es schon
  if (info.label) {
    return (
      <div>
        {msg}
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1 px-1">
            <div className="text-sm font-semibold text-emerald-300">✓ Label erstellt</div>
            <div className="truncate text-xs text-slate-400">{info.label.tracking || 'ohne Sendungsnummer'}</div>
          </div>
          {info.printer && info.label.hasPdf && (
            <button
              type="button"
              onClick={reprint}
              disabled={busy !== null}
              className="min-h-11 rounded-xl bg-slate-800 px-3 text-sm font-semibold text-slate-100 disabled:opacity-50"
            >
              {busy === 'print' ? 'Druckt …' : 'Nochmal drucken'}
            </button>
          )}
          {info.label.hasPdf && (
            <a
              href={`/api/shop/orders/${orderId}/label/pdf`}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-11 items-center rounded-xl bg-slate-800 px-3 text-sm font-semibold text-slate-100"
            >
              PDF
            </a>
          )}
        </div>
      </div>
    );
  }

  const customValue = Number(custom.replace(',', '.'));
  const products = info.products || [];

  return (
    <div>
      {msg}
      {open && (
        <div className="flex flex-col gap-3 px-1 pb-3">
          {orderStatus !== 'processing' && (
            <p className="rounded-lg bg-amber-300 px-3 py-2 text-sm font-medium text-amber-950">
              Bestellung ist „{ORDER_STATUS_LABEL[orderStatus] || orderStatus}“ – wirklich schon verschicken?
            </p>
          )}
          {openCount > 0 && <p className="text-sm text-amber-300">Noch {openCount} {openCount === 1 ? 'Position' : 'Positionen'} nicht abgehakt.</p>}

          <div>
            <div className="pb-1 text-xs font-semibold text-slate-400">Paketart</div>
            <div className="flex flex-wrap gap-2">
              {products.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setProduct(p.id)}
                  aria-pressed={product === p.id}
                  className={`min-h-11 rounded-lg px-3 text-sm ${
                    product === p.id ? 'bg-sky-600 font-semibold text-white' : 'border border-slate-700 bg-slate-800 text-slate-200'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="pb-1 text-xs font-semibold text-slate-400">
              Gewicht{info.weight ? <span className="font-normal text-slate-500"> · laut Shop {kg(toKg(info.weight, info.weightUnit))}</span> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setWeight(p);
                    setCustom('');
                  }}
                  aria-pressed={weight === p && !custom}
                  className={`min-h-11 min-w-16 rounded-lg px-3 text-sm ${
                    weight === p && !custom ? 'bg-sky-600 font-semibold text-white' : 'border border-slate-700 bg-slate-800 text-slate-200'
                  }`}
                >
                  {kg(p)}
                </button>
              ))}
              <label className={`flex min-h-11 items-center gap-1 rounded-lg px-3 ${custom ? 'bg-sky-600 text-white' : 'border border-slate-700 bg-slate-800 text-slate-300'}`}>
                <input
                  inputMode="decimal"
                  value={custom}
                  placeholder="frei"
                  aria-label="Gewicht frei eingeben (kg)"
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^\d.,]/g, '');
                    setCustom(v);
                    const n = Number(v.replace(',', '.'));
                    setWeight(n > 0 ? n : null);
                  }}
                  className="w-14 bg-transparent text-sm outline-none placeholder:text-slate-500"
                />
                <span className="text-sm">kg</span>
              </label>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-slate-400">
            Danach steht die Bestellung im Shop auf „Abgeschlossen“ und der Kunde bekommt die Versandmail.
            {info.printer ? ` Gedruckt wird auf ${info.printer.replace(/^\\\\[^\\]+\\/, '')}.` : ' Kein Label-Drucker gefunden: Das Label kommt nur als PDF.'}
          </p>
        </div>
      )}

      <div className="flex gap-2">
        {open && (
          <button type="button" onClick={() => setOpen(false)} disabled={busy !== null} className="min-h-12 rounded-xl px-4 text-sm text-slate-400">
            Abbrechen
          </button>
        )}
        <button
          type="button"
          onClick={() => (open ? create() : setOpen(true))}
          disabled={busy !== null || (open && (!weight || !product || (custom !== '' && !(customValue > 0))))}
          className={`flex min-h-12 flex-1 items-center justify-center rounded-xl text-base font-semibold disabled:opacity-50 ${
            open || openCount === 0 ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-200'
          }`}
        >
          {busy === 'create'
            ? 'Label wird erstellt …'
            : open
              ? info.printer
                ? `Label erstellen und drucken${weight ? ` · ${kg(weight)}` : ''}`
                : 'Label erstellen'
              : openCount === 0
                ? 'Alles drin – Label erstellen'
                : `Noch ${openCount} – Label erstellen`}
        </button>
      </div>
    </div>
  );
}
