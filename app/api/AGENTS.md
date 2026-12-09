# AGENTS.md – API Routes

## Konventionen
- **Pattern**: `app/api/**/route.ts`
- **Methods**: GET, POST, PUT, PATCH, DELETE
- **Response**: `Response.json({ ... })` mit passenden Status-Codes
- **Validation**: zod für Request-Bodies
- **Auth**: NextAuth Session-Check wo nötig
- **DB**: `import { prisma } from '@/lib/prisma'`
- **Error-Format**: `{ error: string, details?: any }`

## Alle Endpunkte (79 Routes)

### Lokale Mail-Analyse (GLiNER-Dienst, services/mail-ai)
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/settings/mail-ai` | GET, PUT | Aktivierung, lokale/private Dienstadresse und Zugriffsschlüssel; Änderungen nur Admin, Schlüssel wird nie zurückgegeben |
| `/api/settings/mail-ai/test` | POST | Admin-Test: Dienststatus plus Erkennung auf einem erfundenen Text; keine echte Mail, keine DB-Schreibaktion |
| `/api/settings/mail-ai/run` | POST | Admin: Hintergrundprüfung der letzten 24 Stunden sofort anstoßen |
| `/api/settings/mail-ai/stats` | GET | Admin: Trefferquote der Auftragsvorschläge je Feld (richtig/korrigiert/falsch) und getrennt nach Läufen mit/ohne Lernbeispiele; nur Zahlen |
| `/api/orders/[id]/mail-suggestions` | GET, POST | Alle Angemeldeten. GET: offene Vorschläge der lokalen Mail-Analyse zum Auftrag (Feld, Wert, Absicht, Belegsatz), aktuelle Feldwerte, `analyzing` solange Mails des Auftrags ausgewertet werden. POST: Entscheidung `accept` / `acknowledge` / `reject` (optional mit korrigiertem Feld/Wert/Absicht) oder `accept-all` für mehrere Wünsche; schreibt nur Wunsch/Änderung aus dem neuen Mailteil mit Altwert-Prüfung, jede Entscheidung wird in `MailTrainingReview` als Lernbeispiel vermerkt |

Wird eine Mail einem Auftrag zugeordnet (`assignMailToOrder`), werden sie und ihr Gespräch sofort vorrangig ausgewertet (max. 10 Mails). Im Hintergrund zuerst Auftrags-, dann Kundenmails; automatische Absender (noreply, newsletter …) ohne Kunden-/Auftragsbezug werden übersprungen.

Der Dienst ergänzt die Regeln bei der Anonymisierung vor jedem externen KI-Aufruf (`lib/pii/anonymize.ts`) und prüft neue Mails im Hintergrund nach dem Sync (`lib/mail-ai/background.ts`, Funde mit Quelle `ml` in `MailExtraction`). Ohne aktivierten oder erreichbaren Dienst gilt nur die Regelerkennung.

Einrichtung je Rechner über `update.bat` → `services/mail-ai/Install-LocalAi.ps1` (siehe `services/mail-ai/README.md`). Für `127.0.0.1` liest die App den Schlüssel aus `services/mail-ai/data/access-token.txt` und das Sprachmodell aus `data/ollama-model.txt` dieses Rechners; die gemeinsame Einstellung in der Datenbank muss keinen Schlüssel enthalten.

### Lokaler Trainingsmodus (nur Admins)
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/mails/[id]/training` | GET, POST | Markierungen, Feedback und Verlauf; Aktionen review, model und apply. `model` erzeugt Auftragsvorschläge mit dem lokalen Sprachmodell (wie die Hintergrundprüfung) und liefert die aktualisierten Prüfdaten. Apply übernimmt bestätigte Auftragswerte mit Versions- und Altwertprüfung. Kein Cloud-Aufruf. |
| `/api/admin/ai-training` | GET, POST | Nur admin/admin_no_feedback. GET: Einstellung des lokalen Sprachmodells (Ollama). POST: `config` (speichern), `models` (lokal installierte GGUF-Modelle, Cloud-Modelle ausgeblendet). |

Der frühere Laya-Pilot, die eingefrorenen Prüffälle mit Modellvergleich und der JSONL-Export wurden am 29.09.2026 entfernt; die Tabellen `AiTrainingCase`/`AiTrainingResult` bestehen noch (leer). Modellvergleiche laufen über `scripts/bench-mail-ai.ts` bzw. den KI-Harness.

### Lager (Shop-Katalog, Inventur, Laufweg)
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/shop/catalog` | GET | Produkte, Varianten und Kategorien des WooCommerce-Shops aus dem Zwischenspeicher im Server (`lib/shop/catalog.ts`, Kopie in `%TEMP%/mgh-app-shop-catalog.json`). Älter als 15 Min → Auffrischen im Hintergrund; `?refresh=1` wartet auf einen frischen Abgleich (~2–3 Min). Keine Kundendaten. |
| `/api/shop/stock` | POST | `{ updates: [{ id, parentId, stock }] }` (max. 100): schreibt Bestände per Batch in den Shop, schaltet dabei `manage_stock` ein; `parentId` = Hauptprodukt bei Varianten. |
| `/api/shop/orders` | GET | Offene Shop-Bestellungen (`processing`, `on-hold`, `pending`; nach Status, dann älteste zuerst) mit Status, Ort, Stückzahl, Versandart und erster/letzter Laufweg-Station. Antwort `{orders, loadedAt}` sofort aus dem Speicher (älter als 20 s: im Hintergrund aufgefrischt), `?fresh=1` wartet auf den Shop; bereitet die Packlisten im Hintergrund vor; nichts wird geloggt. |
| `/api/shop/orders/[id]` | GET | Packliste einer Bestellung (`lib/shop/orders.ts`): Status, Lieferadresse, Kundennotiz, Positionen nach Laufweg sortiert, Bestand aus dem Shop (`reduced` = Shop hat schon abgezogen), Link ins Shop-Backend. Positionen mit `details` (Variantenmerkmale und freie Angaben aus den Metadaten der Bestellung), `payment` (Summe, Versand, Zahlart, `paidAt`). Aus dem Speicher, solange die Bestellung im Shop unverändert ist (älter als 10 Min.: Bestand wird im Hintergrund aufgefrischt); `?fresh=1` holt neu. |
| `/api/shop/orders/[id]/address` | PUT | Lieferadresse der Shop-Bestellung korrigieren (Felder wie WooCommerce `shipping`), vermerkt es als interne Notiz; gibt die neue Packliste zurück. |
| `/api/shop/orders/[id]/status` | PUT | Status der Shop-Bestellung setzen (`processing` oder `on-hold`), gibt die neue Packliste zurück. WooCommerce vermerkt den Wechsel und schickt die eingestellte Kundenmail. |
| `/api/shop/orders/[id]/waiting` | PUT | „Wartet auf …“ einer Shop-Bestellung setzen (`{text}`, leer = entfernen). Nur in der App-Datenbank (`SystemSetting` `shop:wartet:<id>`), der Shop bleibt unverändert; wird beim Label-Erstellen automatisch entfernt. |
| `/api/shop/orders/[id]/label` | GET, POST | DHL-Label über den Shop-Zusatz `scripts/shop/mgh-dhl-label.php` (`lib/shop/dhl.ts`). GET: Label-Stand, Paketarten, Vorgabe für Paketart und Gewicht, gefundener Label-Drucker; `available: false`, solange der Zusatz fehlt. POST `{product, weight, print}`: Label bei DHL erstellen (Plugin setzt die Bestellung auf „Abgeschlossen“, Versandmail) und auf dem Zebra drucken. |
| `/api/shop/orders/[id]/label/print` | POST | Vorhandenes Label nochmal drucken (`lib/shop/print.ts`, `scripts/print-pdf.ps1`). |
| `/api/shop/orders/[id]/label/pdf` | GET | Label als PDF. |
| `/api/shop/laufweg` | GET, PUT, POST | Reihenfolge der Kategorien im Lager (Stationen, ausgelagerte Unterkategorien, „Liegt woanders“ je Produkt) in `SystemSetting` `shop:laufweg`. POST = PUT für `navigator.sendBeacon` beim Verlassen der Seite. `?base=<updatedAt>` (leer = noch nie gespeichert): nur speichern, wenn seitdem niemand anderes gespeichert hat, sonst 409 `{error, current}`; ohne `base` wie früher. |

### Auth
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/auth/[...nextauth]` | GET, POST | NextAuth Handler (Login, Session, Callback) |

### Users
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/users` | GET, POST | Alle User auflisten / neuen User anlegen |
| `/api/users/[id]` | GET, PUT, DELETE | User lesen, bearbeiten, löschen |

### Customers
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/customers` | GET, POST | Kundenliste / neuen Kunden anlegen |
| `/api/customers/[id]` | GET, PUT, DELETE | Kunde lesen, bearbeiten, löschen |

### Orders
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/orders` | GET, POST | Auftragsliste / neuen Auftrag anlegen |
| `/api/orders/open` | GET | Nur offene Aufträge |
| `/api/orders/[id]` | GET, PUT, DELETE | Auftrag lesen, bearbeiten, löschen |
| `/api/orders/[id]/acknowledge` | POST | Auftrag als gelesen markieren (OrderView) |
| `/api/orders/[id]/assign` | POST | Auftrag einem Mitarbeiter zuweisen |
| `/api/orders/[id]/spec` | GET, PUT | Auftrags-Specs (OrderSpecKV) |
| `/api/orders/[id]/spec/autofill-from-mail` | POST | Specs automatisch aus Mail-Daten befüllen |
| `/api/orders/[id]/suggestions` | GET, POST | Feld-Vorschläge aus Mail-Extraktion |
| `/api/orders/[id]/items` | GET, POST | Auftrags-Positionen (OrderItem) |
| `/api/orders/[id]/items/[itemId]` | PUT, DELETE | Position bearbeiten/löschen |
| `/api/orders/[id]/extras` | GET, POST | Zusatzkosten (OrderExtra) |
| `/api/orders/[id]/images` | GET, POST | Auftragsbilder hochladen/auflisten |
| `/api/orders/[id]/images/link` | POST | Bestehendes Bild mit Auftrag verknüpfen |
| `/api/orders/[id]/messages` | GET, POST | Nachrichten/Notizen zum Auftrag |
| `/api/orders/[id]/tasks` | GET, POST | Aufgaben (OrderTask) erstellen/auflisten |
| `/api/orders/[id]/tasks/[taskId]` | PUT, DELETE | Aufgabe bearbeiten/löschen |
| `/api/orders/[id]/datasheet/latest` | GET | Neuestes Datenblatt des Auftrags |
| `/api/orders/[id]/woocommerce` | POST | Auftrag an WooCommerce senden. Ohne verknüpfte Shop-Bestellung: anlegen. Mit verknüpfter, unbezahlter Bestellung (pending/on-hold/failed): dieselbe Bestellung aktualisieren, keine neue. Bezahlt → 409 `SHOP_ORDER_PAID`. Storniert/erstattet/gelöscht → 409 `SHOP_ORDER_CLOSED`, neu anlegen erst mit `replaceClosed: true`. Läuft schon eine Übertragung → 409 `SYNC_RUNNING`. Mit `customLabel` (Extrakosten) immer eigene Bestellung, die Verknüpfung bleibt. Antwort: Auftrag + `shopAction` (created/updated/recovered) + `shopOrderId` |

### Mails (CRUD)
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/mails` | GET | Alle Mails auflisten (mit Filter) |
| `/api/mails/unread-count` | GET | Anzahl ungelesener Mails |
| `/api/mails/[id]` | GET, PUT, DELETE | Mail lesen, bearbeiten, löschen |
| `/api/mails/[id]/reply` | POST | Auf Mail antworten (SMTP) |
| `/api/mails/[id]/forward-datev` | POST | Mail samt Anhaengen an DATEV weiterleiten |
| `/api/mails/[id]/mark-read` | POST | Mail als gelesen markieren |
| `/api/mails/[id]/context` | GET | Kontext-Daten zur Mail (Kunde, Auftrag) |
| `/api/mails/[id]/extraction` | GET, PATCH | PII-Entities extrahieren / manuell bearbeiten |
| `/api/mails/[id]/contact` | GET, POST | Kontaktdaten (Telefon, Straße, PLZ, Ort) aus dem neuen Mailteil zum Bestätigen beim Anlegen aus der Mail (`lib/mail/contact.ts`). POST `{customerId, contact}` füllt nur leere Kundenfelder und vermerkt bestätigt/korrigiert im Prüfverlauf (Lernbeispiel, Trefferquote). |
| `/api/mails/thread/[threadId]` | GET | Alle Mails eines Threads |

### Mail-System
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/mail/sync` | POST | IMAP-Synchronisation auslösen |
| `/api/mail/health` | GET | Mail-System Health Check |
| `/api/mail/move` | POST | Mail in anderen Ordner verschieben |

### Mail-Accounts
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/mail-accounts` | GET, POST | Mail-Accounts auflisten / anlegen |
| `/api/mail-accounts/[id]` | GET, PUT, DELETE | Account bearbeiten/löschen |
| `/api/mail-accounts/[id]/test` | POST | IMAP/SMTP-Verbindung testen |

### Inbox-Aktionen
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/inbox/assign-order` | POST | Mail einem bestehenden Auftrag zuweisen |
| `/api/inbox/update-meta` | POST | Mail-Metadaten aktualisieren (aktuell nur isRead) |
| `/api/inbox/events` | GET | Server-Sent Events (Realtime-Updates) |
| `/api/inbox/templates` | GET | Antwort-Vorlagen laden |

### KI-Integration (N8N-Webhooks)
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/inbox/summarize` | POST | Mail zusammenfassen (PII-anonymisiert) |
| `/api/inbox/translate` | POST | Mail übersetzen (PII-anonymisiert) |
| `/api/compose-message` | POST | Nachricht per KI verfassen (PII-anonymisiert) |

### Wissensbasis
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/knowledge` | GET, POST | Globale Wissensbasis lesen und Review-Eintraege anlegen |
| `/api/knowledge/[id]` | PATCH, DELETE | Globalen Wissenseintrag bearbeiten oder loeschen |

### Speech-to-Text
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/voice-to-text` | POST | Audio → Text (OpenAI Whisper Fallback) |

### Datasheets & Attachments
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/datasheets/create` | POST | Neues Datenblatt erstellen |
| `/api/attachments/[id]` | GET | Attachment herunterladen |

### Preise & Beschaffung
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/prices` | GET, POST | Preisliste auflisten / anlegen |
| `/api/prices/[id]` | PUT, DELETE | Preis bearbeiten/löschen |
| `/api/procurement` | GET, POST | Beschaffungsliste |

### Reply-Templates
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/reply-templates` | GET, POST | Antwort-Vorlagen CRUD |
| `/api/reply-templates/[id]` | PUT, DELETE | Vorlage bearbeiten/löschen |

### Admin / System
| Route | Methods | Beschreibung |
|---|---|---|
| `/api/health` | GET | App Health Check |
| `/api/feedback` | GET, PATCH | Nur admin. Feedback auflisten, erledigt markieren |
| `/api/feedback/[id]/screenshot` | GET | Nur admin. Screenshot zum Feedback aus `uploads/feedback/` (FILES_ROOT) |
| `/api/pointout/feedback` | POST | Angemeldet. PointOut-Widget: Text, markierter Screenshot, Gerät, letzte Bedienschritte → Tabelle `Feedback`. 30/h je Person |
| `/api/pointout/transcribe` | POST | Angemeldet. PointOut-Spracheingabe → lokaler Whisper (`WHISPER_API_URL`). 60/h je Person |
| `/api/admin/backup` | GET, POST | Backup erstellen/auflisten |
| `/api/admin/backup/auto` | POST | Automatisches tägliches Backup |
| `/api/admin/restore` | POST | Datenbank aus Backup wiederherstellen |
| `/api/admin/update` | GET, POST | Nur admin/admin_no_feedback, nur Hauptrechner (`APP_SELF_UPDATE=1` in `.env` und Produktionsstart; sonst GET `{ enabled: false, reason }`, POST 403). GET: installierter Commit, Branch, geänderte Dateien, ob ein Update läuft, letzter Lauf aus `.update/status.json` und Log-Ende. POST: prüft erneut (Branch main, nichts uncommittet, Fast-Forward, kein laufendes Update) und startet `scripts/app-update.ps1 -Mode Button` über WMI als eigenständigen Prozess; antwortet 202 mit `runId`. Das Skript beendet die App, aktualisiert, baut, migriert erst nach erfolgreichem Build, rollt bei Fehlern zurück und startet die App neu |
| `/api/admin/update/check` | POST | Nur admin, nur Hauptrechner. `git fetch origin main` und Liste der neuen Commits (`HEAD..origin/main`) samt `canFastForward`; ändert nichts am Arbeitsordner |

## Request/Response-Pattern
```typescript
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'

const schema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
})

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const data = schema.parse(body)
    const result = await prisma.customer.create({ data })
    return Response.json(result, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return Response.json({ error: 'Validation failed', details: error.errors }, { status: 400 })
    }
    return Response.json({ error: 'Internal server error' }, { status: 500 })
  }
}
```

## PII-Flow bei KI-Endpunkten
1. Mail-Text laden + Entities extrahieren (`lib/mail/extraction.ts`)
2. PII tokenisieren → `{{NAME_1}}`, `{{ADRESSE_1}}` etc. (`lib/pii/tokenizer.ts`)
3. Anonymisierten Text an N8N-Webhook senden
4. Antwort rehydrieren → Platzhalter durch Originaldaten ersetzen (`lib/pii/anonymize.ts`)
5. Rehydrierte Antwort an Client zurückgeben

## File Uploads
- **Storage**: `uploads/` Verzeichnis + Vercel Blob
- **Access**: `/api/attachments/[id]`
- **Komprimierung**: Client-seitig via Canvas API vor Upload
