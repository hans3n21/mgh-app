# AGENTS.md – MGH App (Root)

## Ziele
- Reproduzierbares Arbeiten für Menschen & Agenten
- Einheitliche Commands, saubere PRs
- Datenschutz: Keine Kundendaten an externe Dienste ohne Anonymisierung

## Projektüberblick
- **Stack**: Next.js 15.4.6 App Router + React 19 + TypeScript
- **Database**: Prisma + PostgreSQL (via `DATABASE_URL`)
- **Styling**: Tailwind CSS v4
- **Auth**: NextAuth v4 (Credentials-Provider, JWT)
- **Mail**: IMAP (imapflow) + SMTP (nodemailer)
- **Package Manager**: npm (package-lock.json)
- **Node Version**: >=18
- **Testing**: vitest (lib/mail/__tests__)
- **PDF**: jspdf + html2canvas (Datenblätter)
- **Validation**: zod

## Features (Überblick)

### Posteingang / Mail-System
- IMAP-Sync aller aktiven Mail-Accounts
- Mail-Threading (In-Reply-To / References)
- Zitierte Inhalte in Threads werden eingeklappt
- Mails einem Auftrag oder Kunden zuordnen
- Antworten direkt aus der App (SMTP)
- Antwort-Vorlagen (ReplyTemplate)
- Ungelesen-Indikator auf Dashboard, Auftragsübersicht und Kommunikation-Tab
- Suche: Betreff/Absender/Empfänger als Teilstring (Trigram-Indizes), Mailtext über Wortindex nach Wortanfängen (`lib/mail/search.ts`)
- Papierkorb-Probelauf: `npm run mail:trash-report` zählt, was sich ausdünnen ließe (löscht nichts)

### PII-Anonymisierung (DSGVO)
- **Erkennung**: Regex (E-Mail, Telefon, IBAN, Adresse, PLZ, Kundennr.), DB-Abgleich (Kunden), Kontext-Patterns (Anrede, Grußformel) — international (DE/EN/FR/ES/IT/NL/SE)
- **Review**: Annotierte Textansicht mit manueller Markierung/Entmarkierung
- **Tokenisierung**: PII wird durch Platzhalter ersetzt (z.B. `{{NAME_1}}`, `{{ADRESSE_1}}`)
- **Rehydrierung**: KI-Antwort wird wieder mit Originaldaten aufgefüllt
- **Dateien**: `lib/mail/extraction.ts`, `lib/pii/anonymize.ts`, `lib/pii/tokenizer.ts`

### KI-Integration (extern via N8N-Webhooks)
- Zusammenfassen (`/api/inbox/summarize`)
- Übersetzen (`/api/inbox/translate`)
- Nachricht verfassen (`/api/compose-message`)
- Alle Anfragen werden PII-anonymisiert gesendet, Antworten rehydriert

### Aufträge
- CRUD mit human-readable IDs (ORD-2026-001)
- 8 Auftragstypen (GUITAR, BODY, NECK, REPAIR, PICKGUARD, PICKUPS, ENGRAVING, FINISH_ONLY)
- Spec-Presets pro Auftragstyp (`lib/order-presets.ts`)
- Datenblatt-Aufbau für Gitarre/Body/Hals nach der Word-Vorlage des Chefs: feste Blöcke (links Body + Hals, rechts Finish + Hardware) mit zusammengefassten Zeilen, gemeinsam für PDF und Auftragsansicht (`lib/datasheet-layout.ts`, PDF-Tabelle `lib/pdf/datasheet-blocks.ts`)
- Datenblatt-PDF-Generierung mit Versionierung
- Preis-Kalkulation (OrderItem, OrderExtra)
- Bild-Verwaltung mit Scopes und Lightbox (inkl. PDF-Vorschau)
- Client-seitige Bildkomprimierung vor Upload
- Update-Nachrichten an Kunden (Template konfigurierbar)

### Lager (Packen, Inventur, Laufweg, Einkauf)
- `/app/lager`: offene Shop-Bestellungen nach Status gruppiert, ab Tablet-Breite (768 px, auch hochkant) mit der Packliste als zweiter Spalte, Bestelldatum als „heute / gestern / vor N Tagen“ (`lib/shop/dates.ts`), „Wartet auf …“-Hinweis gelb (solche Bestellungen stehen am Ende ihrer Gruppe), „Älteste / Neueste zuerst“ umschaltbar (gemerkt auf dem Gerät), Lieferland fürs Ausland als Schild neben dem Namen (`lib/shop/country.ts`), alle Lagerorte der Bestellung. `/app/lager/packen/[id]`: Packliste (Handy) mit „‹ Übersicht“ oben, das beim Scrollen als feste Leiste stehen bleibt, Kunde und Adresse oben, Teile nach Laufweg sortiert und jedes mit „Ort: …“, abhaken (Häkchen nur auf dem Gerät), „Bestand nach Entnahme“ direkt ändern, Teil „liegt woanders“ ablegen, Angaben zur Position aus der Bestellung (z. B. „Pickguard: 1:1 Kopie Tortoise“) gelb hervorgehoben, Produktbild antippen für die große Ansicht, unten die Bestellsumme mit Versand, Zahlart und „bezahlt am …“ bzw. „noch nicht bezahlt“, Status-Schild antippen für „In Bearbeitung“ / „In Wartestellung“, „Wartet auf etwas?“ mit noch nicht abgehakten Teilen als Vorschlag (`lib/shop/waiting.ts`). Lieferadresse antippen zum Korrigieren; abgekürzte Straßen („Hauptstr.“) werden als Vorschlag ausgeschrieben vorausgefüllt (`lib/shop/address.ts`)
- DHL-Label aus der App: Paketart und Gewicht (0,5 kg / 1 kg / 2 kg / frei) wählen, Label wird über den Shop-Zusatz `scripts/shop/mgh-dhl-label.php` (im Shop als Code Snippet eingebaut) erstellt und am Hauptrechner auf dem Zebra GK420d gedruckt (`scripts/print-pdf.ps1`, nur Windows-Bordmittel; Drucker per `LABEL_PRINTER` oder automatisch „GK420“/„ZDesigner“). Ohne Shop-Zusatz verlinkt die App die Bestellung im Shop-Backend
- Produktbilder im Lager kommen verkleinert über den Bild-Optimierer der App (`/_next/image`, Shop-Host aus `WC_BASE_URL` in `next.config.ts`, 30 Tage in `.next/cache/images`): Der Shop hat keine kleinen Vorschauen unter festem Namen und verbietet dem Browser das Zwischenspeichern
- `/app/lager/inventur`: Inventur am Handy – alle Shop-Produkte mit Varianten, Suche nach Art.-Nr. (PUZ, HW, AP …) oder Name, Bestand ändern und gesammelt in den Shop schreiben
- Laufweg speichern ist gegen Überschreiben geschützt: gespeichert wird nur, wenn seit dem Laden niemand anderes gespeichert hat (`?base=<updatedAt>`, sonst 409); „Liegt woanders“ aus Inventur und Packliste wird dann auf den neuen Stand angewandt, Änderungen auf der Laufweg-Seite verworfen (Hinweis)
- `/app/lager/laufweg`: Grundriss oben (U links/hinten/rechts + Turm, Nummern nach Laufweg, antippen springt zur Station; `components/lager/LagerPlan.tsx`), Kategorien in Laufrichtung sortieren (Stationen, z. B. U links/hinten/rechts + Turm), Unterkategorien oder einzelne Teile woanders ablegen; Packlisten folgen dieser Reihenfolge
- `/app/lager/einkauf`: Einkauf/Beschaffung (früher eigener Menüpunkt, `/app/procurement` leitet um)
- Logik: `lib/shop/laufweg.ts` (rein, getestet), Katalog-Zwischenspeicher `lib/shop/catalog.ts`, Bestellungen `lib/shop/orders.ts` (Packlisten im Speicher, im Hintergrund vorbereitet), Label `lib/shop/dhl.ts` + `lib/shop/print.ts`, Laufweg in `SystemSetting` `shop:laufweg`

### Aufgaben-Delegation (OrderTask)
- Aufgaben an Kollegen delegieren, optional mit Anhängen
- Status: open / done
- Anzeige im Dashboard und im Kommunikations-Tab

### Spracheingabe (Speech-to-Text)
- Web Speech API (de-DE) als Standard
- Konfigurierbar: OpenAI Whisper API als Alternative
- Mikrofon-Button in allen Texteingabefeldern

### Sonstiges
- Kundenverwaltung (Customer CRUD)
- Beschaffung (ProcurementItem)
- WooCommerce-Integration: „Auftrag in Shop“ legt einmal an und aktualisiert danach dieselbe Shop-Bestellung, solange sie unbezahlt ist (`lib/woocommerce.ts`, `lib/shop-sync-client.ts`); Extrakosten sind eigene Bestellungen
- Feedback-System: PointOut-Widget (Screenshot, Markierungen, Sprache), Abarbeiten in Claude Code mit `/feedback` (`.claude/skills/feedback`, `npm run feedback`)
- Backup/Restore (PostgreSQL JSON-Backup)
- App-Update: `update.bat` (von Hand) und der Knopf unter Einstellungen → App-Update (nur Admins, nur auf dem Hauptrechner mit `APP_SELF_UPDATE=1` in der `.env`) nutzen dasselbe Skript `scripts/app-update.ps1`: erst bauen, dann migrieren, bei Fehlern zurück zum alten Stand; Status und Logs unter `.update/`
- Benutzerverwaltung mit Rollen (admin, admin_no_feedback, staff)
- PWA-fähig (Service Worker)
- SSE / Realtime für Posteingang-Updates

## Setup (lokal)
1. Node >=18, PostgreSQL verfügbar
2. `.env` mit `DATABASE_URL` und Mail-Credentials
3. `npm install`
4. `npx prisma migrate dev` (erste Installation)
5. `npm run db:seed`
6. `npm run dev`

## Standard-Commands
| Command | Beschreibung |
|---|---|
| `npm run dev` | Dev-Server (Turbopack) |
| `npm run dev:network` | Dev mit HTTPS + Netzwerkzugriff |
| `npm run build` | Produktions-Build |
| `npm start` | Produktions-Server |
| `npm run start:network` | Produktions-Server (Netzwerk) |
| `npm run lint` | ESLint |
| `npm run db:reset` | DB zurücksetzen + Seed |
| `npm run db:seed` | Seed-Daten laden |
| `npm run db:backup` | PostgreSQL-Backup |
| `npm run smoke` | Smoke Tests |
| `npm run imap:check` | IMAP-Verbindung testen |
| `npm run mail:sync` | Mail-Synchronisation (einmalig) |
| `npm run mail:sync-worker` | Mail-Sync-Worker (dauerhaft) |
| `npm run mail:trash-report` | Papierkorb-Probelauf (nur Lesen) |
| `npm run feedback` | Offenes App-Feedback anzeigen (`show`/`resolve`/`reopen <id>`) |

## Arbeitsregeln
- **Vor PR**: `npm run lint && npm run build` muss erfolgreich sein
- **Path Aliases**: `@/*` → Root (tsconfig.json)
- **Kein** Editieren von uploads/, .env*, keys/
- **Kein** Push von Secrets

## Projektstruktur
```
app/                    # Next.js App Router (Pages + API)
├── (auth)/             # Auth-Bereich (Login)
├── api/                # 68 API Route Handler
└── app/                # Haupt-App (/app/*)
    ├── customers/      # Kundenverwaltung
    ├── orders/         # Aufträge
    ├── posteingang/    # Mail-Inbox
    ├── prices/         # Preise & Leistungen
    ├── procurement/    # Beschaffung
    └── settings/       # Einstellungen
components/             # React-Komponenten (~45 Dateien)
├── inbox/              # Posteingang-UI (15 Komponenten)
├── spec/               # Spec-Formulare
lib/                    # Business Logic
├── mail/               # Mail-Verarbeitung (20 Module)
├── pii/                # PII-Anonymisierung
├── inbox/              # Inbox-Parsing
├── lang/               # Spracherkennung
prisma/                 # Database
├── schema.prisma       # 26 Models, 3 Enums
├── migrations/         # 12 Migrations
└── seed.ts             # Seed-Daten
scripts/                # Utility-Scripts (19 Dateien)
uploads/                # User-Uploads (NO-TOUCH)
```

## Sicherheit & PII
- **Externe LLMs**: nur mit anonymisierten Daten (PII-Pipeline)
- **Logs**: keine Kundendaten
- **Uploads**: `uploads/` nicht durch Agenten bearbeiten
- **Env-Variablen**: nur `NEXT_PUBLIC_*` im Client-Code
- **Passwörter**: bcrypt-gehasht

## PR-Checkliste
- [ ] `npm run lint` erfolgreich
- [ ] `npm run build` erfolgreich
- [ ] Keine Secrets/PII in Code oder PR-Text
- [ ] DB-Änderungen: Migration erstellt (`npx prisma migrate dev --name beschreibung`)
- [ ] Neue API-Endpunkte in `app/api/AGENTS.md` dokumentiert

## No-Touch-Zonen für Agenten
- `uploads/` (User-Uploads)
- `.next/`, `node_modules/`
- `.env`, `.env.*`, `keys/`
- Datenbank direkt (nur über Prisma CLI)
