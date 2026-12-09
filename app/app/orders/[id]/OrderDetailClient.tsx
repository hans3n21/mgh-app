'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import OrderDetailTabsNew from '@/components/OrderDetailTabsNew';
import { normalizeWorkflowStatus, WORKFLOW_STATUSES, WORKFLOW_STATUS_LABEL, WORKFLOW_STATUS_CLASS } from '@/lib/order-status';
import { syncOrderToShop } from '@/lib/shop-sync-client';

interface OrderImageLocal {
  id: string;
  path: string;
  comment: string | null;
  position: number;
  attach: boolean;
  scope: string | null;
  fieldKey: string | null;
  createdAt: Date;
}

interface Order {
  id: string;
  title: string;
  type: string;
  status: string;
  createdAt: Date;
  nextStep?: string | null;
  assigneeId: string | null;
  customer: { id: string; name: string; email: string | null; phone: string | null } | null;
  assignee: { id: string; name: string } | null;
  specs: Array<{ id: string; key: string; value: string }>;
  items: Array<{
    id: string;
    label: string;
    qty: number;
    unitPrice: number;
    total: number;
    priceItem?: { id: string; label: string } | null;
  }>;
  images: Array<OrderImageLocal>;
  messages: Array<{
    id: string;
    body: string;
    createdAt: Date;
    senderType: string;
    sender?: { id: string; name: string } | null;
  }>;
  mails?: Array<{
    id: string;
    subject: string | null;
    fromName: string | null;
    fromEmail: string;
    text: string | null;
    html: string | null;
    date: Date;
    folder: string;
    senderId: string | null;
    attachments: Array<{ id: string; filename: string; mimeType: string | null; size: number }>;
  }>;
  wcOrderId?: string | null;
  finalAmountCents?: number | null;
  paymentStatus?: string | null;
  paymentMethod?: string | null;
  depositAmountCents?: number | null;
  depositPaidAt?: Date | string | null;
  paidAt?: Date | string | null;
  shippingCents?: number | null;
}

interface OrderTaskEntry {
  id: string;
  title: string;
  note: string | null;
  status: string;
  completedAt: string | null;
  createdAt: string;
  assignee: { id: string; name: string };
  creator: { id: string; name: string };
}

interface OrderDetailClientProps {
  order: Order;
  users: Array<{ id: string; name: string }>;
  currentUserId: string;
  hasUnreadComm?: boolean;
  initialTasks?: OrderTaskEntry[];
  customerOtherOrdersCount?: number;
}

/** Position des Status in der Workflow-Reihenfolge — Grundlage der Schrittanzeige. */
function statusToIndex(status: string): number {
  return Math.max(WORKFLOW_STATUSES.indexOf(normalizeWorkflowStatus(status)), 0);
}

export default function OrderDetailClient({ order: initialOrder, users, currentUserId, hasUnreadComm, initialTasks, customerOtherOrdersCount }: OrderDetailClientProps) {
  const [order, setOrder] = useState(initialOrder);

  // Nach Kundenwechsel/-abspaltung liefert router.refresh() frische Props —
  // ohne diesen Abgleich zeigten Kunde-Karte und Wechsel-Modal weiter den
  // alten Kunden, weil useState nur den Stand vom ersten Mount kennt.
  React.useEffect(() => {
    setOrder((prev) => ({ ...prev, customer: initialOrder.customer }));
  }, [initialOrder.customer]);
  const [priceItems, setPriceItems] = useState<Array<{
    id: string;
    category: string;
    label: string;
    unit?: string;
    price?: number;
    min?: number;
    max?: number;
    priceText?: string | null;
  }>>([]);
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const [shopAmount, setShopAmount] = useState<string>(
    initialOrder.finalAmountCents != null ? String(initialOrder.finalAmountCents / 100) : ''
  ); // € optional
  const [extraDialogOpen, setExtraDialogOpen] = useState(false);
  const [extraAmount, setExtraAmount] = useState('');
  const [extraLabel, setExtraLabel] = useState('');
  const [createOrderForExtra, setCreateOrderForExtra] = useState(false);

  // Lade Preisliste beim Mount
  React.useEffect(() => {
    fetch('/api/prices')
      .then(res => res.json())
      .then(data => setPriceItems(data))
      .catch(console.error);
  }, []);

  const handleStatusChange = async (newStatus: string) => {
    try {
      const response = await fetch(`/api/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });

      if (response.ok) {
        const updatedOrder = await response.json();
        setOrder(updatedOrder);
        router.refresh();
      }
    } catch (error) {
      console.error('Fehler beim Status-Update:', error);
    }
  };

  const handleAssigneeChange = async (newAssigneeId: string) => {
    try {
      const response = await fetch(`/api/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assigneeId: newAssigneeId || null }),
      });

      if (response.ok) {
        const updatedOrder = await response.json();
        setOrder(updatedOrder);
        router.refresh();
      }
    } catch (error) {
      console.error('Fehler beim Assignee-Update:', error);
    }
  };

  const handleImagesChange = (newImages: OrderImageLocal[]) => {
    setOrder({ ...order, images: newImages });
  };



  const handleMessagesChange = (newMessages: typeof order.messages) => {
    setOrder({ ...order, messages: newMessages });
  };

  const handlePaymentStatusChange = async (newPaymentStatus: string) => {
    try {
      const response = await fetch(`/api/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentStatus: newPaymentStatus }),
      });

      if (response.ok) {
        const updatedOrder = await response.json();
        setOrder(updatedOrder);
        router.refresh();
      }
    } catch (error) {
      console.error('Fehler beim PaymentStatus-Update:', error);
    }
  };

  const handlePaymentMethodChange = async (newPaymentMethod: 'paypal' | 'direktueberweisung' | null) => {
    try {
      const response = await fetch(`/api/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentMethod: newPaymentMethod }),
      });

      if (response.ok) {
        const updatedOrder = await response.json();
        setOrder(updatedOrder);
        router.refresh();
      }
    } catch (error) {
      console.error('Fehler beim PaymentMethod-Update:', error);
    }
  };

  const handleDepositAmountChange = async (newDepositAmountCents: number | null) => {
    try {
      const response = await fetch(`/api/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ depositAmountCents: newDepositAmountCents }),
      });

      if (response.ok) {
        const updatedOrder = await response.json();
        setOrder(updatedOrder);
        router.refresh();
      }
    } catch (error) {
      console.error('Fehler beim DepositAmount-Update:', error);
    }
  };

  // Zahlungsdaten (angezahlt am / bezahlt am): YYYY-MM-DD oder null zum Löschen
  const patchOrderField = async (body: Record<string, unknown>, label: string) => {
    try {
      const response = await fetch(`/api/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (response.ok) {
        const updatedOrder = await response.json();
        setOrder(updatedOrder);
        router.refresh();
      }
    } catch (error) {
      console.error(`Fehler beim ${label}-Update:`, error);
    }
  };

  const handleDepositPaidAtChange = (date: string | null) =>
    patchOrderField({ depositPaidAt: date }, 'DepositPaidAt');
  const handlePaidAtChange = (date: string | null) =>
    patchOrderField({ paidAt: date }, 'PaidAt');
  const handleShippingChange = (newShippingCents: number | null) =>
    patchOrderField({ shippingCents: newShippingCents }, 'Shipping');

  // Auftragsnotiz ("zahlt im November"): beantwortet die Rueckfrage "was ist
  // eigentlich mit dem Auftrag?", ohne dass jemand Mails durchforsten muss.
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  // Escape schliesst das Feld und loest dabei ein blur aus — ohne dieses Flag
  // wuerde der verworfene Entwurf trotzdem gespeichert.
  const noteCancelledRef = React.useRef(false);
  const startEditNote = () => {
    setNoteDraft(order.nextStep ?? '');
    noteCancelledRef.current = false;
    setEditingNote(true);
  };
  const cancelEditNote = () => {
    noteCancelledRef.current = true;
    setEditingNote(false);
  };
  const saveNote = async () => {
    if (noteCancelledRef.current) return;
    const trimmed = noteDraft.trim();
    setEditingNote(false);
    if (trimmed === (order.nextStep ?? '')) return;
    await patchOrderField({ nextStep: trimmed || null }, 'Notiz');
  };

  // Sperre gegen Doppelklick: der State greift erst nach dem naechsten Render,
  // ein schneller zweiter Klick kaeme sonst noch durch.
  const syncLock = React.useRef(false);
  const syncToShop = async (amountInput?: string) => {
    if (syncLock.current) return;
    syncLock.current = true;
    setSyncing(true);
    try {
      // Betrag optional wandeln -> Cents
      let amountCents: number | undefined = undefined;
      const raw = (amountInput ?? shopAmount).trim();
      if (raw) {
        const parsed = parseFloat(raw.replace(',', '.'));
        if (!isNaN(parsed) && isFinite(parsed) && parsed > 0) {
          amountCents = Math.round(parsed * 100);
        }
      }

      const result = await syncOrderToShop({
        orderId: order.id,
        amountCents,
        shopOrderId: order.wcOrderId,
        shippingCents: order.shippingCents,
      });
      if (result.ok && result.order) {
        setOrder((prev) => ({ ...prev, ...result.order }));
        router.refresh();
      }
    } finally {
      syncLock.current = false;
      setSyncing(false);
    }
  };

  const normalizedStatus = normalizeWorkflowStatus(order.status);
  const statusIndex = statusToIndex(order.status);

  return (
    <div className="w-full space-y-3">
      {/*
        Vorher standen hier drei Darstellungen DESSELBEN Werts uebereinander:
        ein farbiger Chip "Eingang", ein Auswahlfeld mit "Eingang" und eine
        Prozentzahl, die nichts anderes ist als Position durch Anzahl. Dazu die
        Ueberschrift "Workflow", die nichts erklaert. Zusammen 171 px, auf dem
        Handy fast ein Viertel des Bildschirms, bevor der erste Inhalt kam.

        Jetzt: der Chip IST das Auswahlfeld (samt Statusfarbe), daneben der
        Mitarbeiter, darunter eine Schrittanzeige statt der Scheingenauigkeit
        "17%". Eine Zeile statt vier.
      */}
      {/* Ohne eigene Kartenoptik: Rahmen, Hintergrund, Schatten und 12-16px
          Polsterung liessen die Statuszeile wie ein eigenes Panel wirken, obwohl
          sie inhaltlich zum Kopf gehoert — und sie steht auf jedem Reiter. */}
      <div className="pt-1">
        <div className="flex items-center gap-2">
          <div className={`relative shrink-0 rounded-full border ${WORKFLOW_STATUS_CLASS[normalizedStatus]}`}>
            <select
              value={normalizedStatus}
              onChange={(e) => handleStatusChange(e.target.value)}
              aria-label="Status"
              title="Status ändern"
              className="h-8 cursor-pointer appearance-none rounded-full bg-transparent py-0 pl-3 pr-7 text-xs font-medium text-inherit outline-none [&>option]:bg-slate-900 [&>option]:text-slate-100"
            >
              {WORKFLOW_STATUSES.map((statusKey) => (
                <option key={statusKey} value={statusKey}>
                  {WORKFLOW_STATUS_LABEL[statusKey]}
                </option>
              ))}
            </select>
            <svg className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
            </svg>
          </div>

          {/* Die beiden Übergänge, die im Alltag anstehen, als eigene Knöpfe —
              das Status-Auswahlfeld deckt weiterhin jeden Sonderweg ab. */}
          {normalizedStatus === 'draft' && (
            <button
              type="button"
              onClick={() => handleStatusChange('awaiting_payment')}
              className="h-8 shrink-0 rounded-full bg-sky-600 px-3 text-xs font-semibold text-white hover:bg-sky-500"
              title="Auftrag freigeben — wartet danach auf die (An-)Zahlung"
            >
              Freigeben
            </button>
          )}
          {normalizedStatus === 'awaiting_payment' && (
            <button
              type="button"
              onClick={() => handleStatusChange('intake')}
              className="h-8 shrink-0 rounded-full border border-cyan-700/70 bg-cyan-900/30 px-3 text-xs font-semibold text-cyan-200 hover:bg-cyan-900/50"
              title="Ohne Zahlungseingang aktivieren (z. B. Werbe-Gitarre)"
            >
              Ohne Zahlung aktivieren
            </button>
          )}

          {/* Personensymbol statt Beschriftung "Mitarbeiter": das Wort kostet auf
              375 px die Haelfte des Feldes, und ein Name daneben sagt ohnehin,
              worum es geht. */}
          <div className="relative min-w-0 flex-1 rounded-full border border-slate-700 bg-slate-900/60 sm:max-w-[13rem]">
            <svg className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
            <select
              value={order.assigneeId || ''}
              onChange={(e) => handleAssigneeChange(e.target.value)}
              aria-label="Mitarbeiter"
              title="Mitarbeiter zuweisen"
              className="h-8 w-full cursor-pointer appearance-none truncate rounded-full bg-transparent py-0 pl-8 pr-7 text-xs text-slate-200 outline-none [&>option]:bg-slate-900 [&>option]:text-slate-100"
            >
              <option value="">Nicht zugewiesen</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </select>
            <svg className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
            </svg>
          </div>

          {/* Auf dem Handy nur zeigen, wenn es den Shop-Auftrag WIRKLICH gibt:
              "Kein Shop" ist die Abwesenheit einer Information und hat dem
              Mitarbeiterfeld so viel Breite genommen, dass von "Admin" nur
              noch "A" uebrig blieb. Auf breiten Schirmen ist Platz genug. */}
          {order.wcOrderId ? (
            <span className="shrink-0 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-200">
              Shop #{order.wcOrderId}
            </span>
          ) : (
            <span className="hidden shrink-0 rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-400 sm:inline-block">
              Kein Shop
            </span>
          )}
        </div>

        {/* Auftragsnotiz: bewusst weit oben und leicht abgesetzt (amber), aber
            kein Alarm — sie soll beim Öffnen sofort beantworten, was mit dem
            Auftrag ist ("zahlt im November"), gerade bei Entwürfen und
            wartenden Zahlungen. */}
        {editingNote ? (
          <div className="mt-2 flex items-center gap-2">
            <span aria-hidden="true">📝</span>
            <input
              autoFocus
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              onBlur={() => void saveNote()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                if (e.key === 'Escape') cancelEditNote();
              }}
              maxLength={500}
              placeholder="Notiz zum Auftrag — z. B. „zahlt im November“"
              className="min-w-0 flex-1 rounded-lg border border-amber-500/40 bg-slate-950 px-3 py-1.5 text-sm text-amber-100 placeholder-slate-500 outline-none"
            />
          </div>
        ) : order.nextStep ? (
          <button
            type="button"
            onClick={startEditNote}
            className="mt-2 flex w-full items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-left text-sm text-amber-200 transition-colors hover:bg-amber-500/15"
            title="Notiz bearbeiten"
          >
            <span aria-hidden="true">📝</span>
            <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{order.nextStep}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={startEditNote}
            className="mt-2 text-xs text-slate-500 transition-colors hover:text-amber-300"
          >
            📝 Notiz hinzufügen
          </button>
        )}

        {/* Sechs Segmente statt Prozentbalken — die Zahl war nur Position durch
            Anzahl und gaukelte eine Genauigkeit vor, die es nicht gibt. */}
        <div
          className="mt-2 flex gap-1"
          title={`Schritt ${statusIndex + 1} von ${WORKFLOW_STATUSES.length}: ${WORKFLOW_STATUS_LABEL[normalizedStatus]}`}
        >
          {WORKFLOW_STATUSES.map((statusKey, index) => (
            <span
              key={statusKey}
              className={`h-1 flex-1 rounded-full transition-colors ${index <= statusIndex ? 'bg-sky-500' : 'bg-slate-800'}`}
            />
          ))}
        </div>
      </div>

      {/* Tabs - Vollbreite */}
      <OrderDetailTabsNew
        orderId={order.id}
        orderType={order.type}
        specs={order.specs}
        images={order.images.map(img => ({
          ...img,
          comment: img.comment ?? undefined,
          scope: img.scope ?? undefined,
          fieldKey: img.fieldKey ?? undefined,
        }))}
        messages={order.messages}
        priceItems={priceItems}
        status={order.status}
        assigneeId={order.assigneeId}
        users={users}
        currentUserId={currentUserId}
        order={{
          ...order,
          customer: order.customer ? {
            ...order.customer,
            email: order.customer.email ?? undefined,
            phone: order.customer.phone ?? undefined,
          } : null,
        }}
        paymentStatus={order.paymentStatus}
        paymentMethod={order.paymentMethod}
        depositAmountCents={order.depositAmountCents}
        depositPaidAt={order.depositPaidAt}
        paidAt={order.paidAt}
        shippingCents={order.shippingCents}
        onDepositPaidAtChange={handleDepositPaidAtChange}
        onPaidAtChange={handlePaidAtChange}
        onShippingChange={handleShippingChange}
        onStatusChange={handleStatusChange}
        onAssigneeChange={handleAssigneeChange}
        onImagesChange={(images) => {
          handleImagesChange(images.map(img => ({
            ...img,
            comment: img.comment ?? null,
            scope: img.scope ?? null,
            fieldKey: img.fieldKey ?? null,
          })));
        }}
        onMessagesChange={handleMessagesChange}
        onPaymentStatusChange={handlePaymentStatusChange}
        onPaymentMethodChange={handlePaymentMethodChange}
        onDepositAmountChange={handleDepositAmountChange}
        shopAmount={shopAmount}
        shopOrderId={order.wcOrderId ?? null}
        shopSyncing={syncing}
        onSyncToShop={(amount) => { void syncToShop(amount); }}
        amountLocked={order.finalAmountCents != null}
        onShopAmountChange={(amount) => {
          setShopAmount(amount);
        }}
        hasUnreadComm={hasUnreadComm}
        initialTasks={initialTasks}
        customerOtherOrdersCount={customerOtherOrdersCount}
      />
    </div>
  );
}
