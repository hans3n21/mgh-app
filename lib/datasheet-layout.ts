// Aufbau des Datenblatts nach der alten Word-Vorlage des Chefs (10/2026):
// feste Bloecke -- links Body, darunter Hals; rechts Finish, darunter Hardware --
// und je Block Zeilen, die mehrere Felder zusammenfassen ("Griffbrett" =
// Material, Bünde, Mensur, Radius). PDF und Auftragsansicht lesen beide hier,
// damit sie nicht auseinanderlaufen. Gilt fuer Gitarre, Body und Hals.
import {
  CATEGORY_LABELS,
  CHECKBOX_DETAIL_FIELDS,
  DETAIL_FIELD_BY_CHECKBOX,
  FIELD_LABELS,
  getCategoriesForOrderType,
  getFieldsForCategory,
  isCheckedSpecValue,
  type CategoryKey,
} from './order-presets';

/** Feld in einer Zeile, optional mit vorangestellter Bezeichnung ("Radius 12\"") */
type LinePart = string | { key: string; prefix: string };
/** strong: fett gesetzt (Modellname) */
type LineDef = { prefix?: string; strong?: boolean; parts: LinePart[] };
/** viewLabel: Beschriftung der Kopfzeile in der App, wo der Blockname schon als Ueberschrift steht */
type RowDef = { label: string; viewLabel?: string; head?: boolean; lines: LineDef[] };

const line = (...parts: LinePart[]): LineDef => ({ parts });
const labeled = (prefix: string, ...parts: LinePart[]): LineDef => ({ prefix, parts });
const strong = (...parts: LinePart[]): LineDef => ({ strong: true, parts });

/**
 * Zeilen je Block. Die erste Zeile ist die Kopfzeile des Blocks (in der Vorlage
 * "Body:", "Neck:" ...). Ein Feld, das der Auftragstyp nicht hat, faellt einfach
 * weg -- so passen dieselben Zeilen fuer Gitarre, Body und Hals.
 */
const ROWS: Partial<Record<CategoryKey, RowDef[]>> = {
  body: [
    {
      label: 'Body',
      viewLabel: 'Modell & Holz',
      head: true,
      // Feedback 28.10.2026: Modellname fett ganz oben, darunter die Hoelzer
      lines: [
        strong('body_shape', 'string_count'),
        line('body_material', 'body_thickness'),
        line('body_has_top'),
        labeled('Top: ', 'body_top', 'body_top_thickness'),
      ],
    },
    {
      label: 'Hals-Konstruktion',
      lines: [line('neck_construction'), labeled('Halstasche: ', 'neck_pocket'), line('customer_provides_neck')],
    },
    { label: 'Tonabnehmer-Fräsungen', lines: [line('pickups_routes', 'pickup_mount_direct', 'pickup_mount_frame')] },
    // Layout und "Elektronik" sind keine Dubletten: real steht fast immer Verschiedenes drin.
    { label: 'Elektronik', lines: [line('body_electronics_layout'), line('electronics'), line('elektronikparts')] },
    { label: 'Brücken-Typ', lines: [line('bridge_type')] },
    {
      label: 'Body-Extras',
      lines: [
        line('body_shaping'),
        line('body_extras'),
        line(
          'body_binding',
          'pickguard',
          'pickguard_checkbox',
          'pickguard_material',
          'battery_compartment',
          'battery_compartment_checkbox',
          'battery_compartment_details',
        ),
      ],
    },
    { label: 'Body-Notizen', lines: [line('body_notes')] },
  ],
  finish: [
    { label: 'Finish', viewLabel: 'Lackart', head: true, lines: [line('finish_type')] },
    {
      label: 'Body-Finish',
      lines: [
        line('finish_body', 'body_surface_treatment'),
        labeled('Top: ', 'finish_body_top'),
        labeled('Korpus: ', 'finish_body_back'),
      ],
    },
    { label: 'Hals-Finish', lines: [line('finish_neck'), labeled('Headstock: ', 'headstock_finish')] },
    { label: 'Headstock Logo', lines: [line('headstock_logo', 'headstock_logo_notes')] },
  ],
  neck: [
    { label: 'Hals', viewLabel: 'Hals-Holz', head: true, lines: [line('neck_wood')] },
    // Saitenzahl (nur Hals-Auftrag) gehoert zum Headstock, wie "MGH Crusader 8-String 4L/4R"
    { label: 'Headstock-Typ', lines: [line('headstock_type', 'string_count')] },
    {
      label: 'Griffbrett',
      lines: [line('fretboard_material', 'frets'), line('fretboard_scale', { key: 'fretboard_radius', prefix: 'Radius ' })],
    },
    { label: 'Sattel', lines: [line('nut')] },
    { label: 'Inlays', lines: [labeled('Side-Dots: ', 'side_dots'), line('inlays')] },
    { label: 'Trussrod', lines: [line('trussrod', 'neck_carbon_rods', 'spokewheel')] },
    { label: 'Halsform', lines: [line('neck_shape')] },
    // Nur beim Hals-Auftrag -- bei der Gitarre stehen die Mechaniken unter Hardware.
    { label: 'Mechaniken', lines: [line('tuners', 'locking_tuners')] },
    { label: 'Hals-Extras', lines: [line('neck_extras'), line('neck_binding')] },
    { label: 'Halsfuß', lines: [line('neck_foot'), line('customer_provides_body')] },
    { label: 'Hals-Notizen', lines: [line('neck_notes')] },
  ],
  hardware: [
    { label: 'Hardware', viewLabel: 'Hardware-Farbe', head: true, lines: [line('hardware_color')] },
    { label: 'Pickups', lines: [line('pickups'), line('pickups_style')] },
    { label: 'Mechaniken', lines: [line('tuners', 'locking_tuners')] },
    { label: 'Gurtpins', lines: [line('strap_pins')] },
    { label: 'Hardware-Extras', lines: [line('hardware_extras')] },
    { label: 'Saitenstärke', lines: [line('strings')] },
    { label: 'Tuning', lines: [line('tuning')] },
  ],
};

/** Allgemeine Notizen stehen ueber die volle Breite unter allen Bloecken. */
const FOOTER_ROWS: RowDef[] = [{ label: 'Notizen', lines: [line('notes')] }];

/** Linke und rechte Spalte -- Bloecke derselben Hoehe stehen nebeneinander. */
export const DATASHEET_LEFT: CategoryKey[] = ['body', 'neck'];
export const DATASHEET_RIGHT: CategoryKey[] = ['finish', 'hardware'];

/**
 * Wird bei aktivem Haken statt "Ja" geschrieben, ohne Haken mit Freitext als
 * Bezeichnung davor ("Batteriefach: 9V-Block").
 */
const YES_TEXT: Record<string, string> = {
  body_has_top: 'mit Top',
  pickup_mount_direct: 'Direct Mount',
  pickup_mount_frame: 'Frame Mount',
  customer_provides_neck: 'Kunde liefert Hals',
  customer_provides_body: 'Kunde liefert Body',
  body_binding: 'Binding',
  neck_binding: 'Binding',
  pickguard: 'Pickguard',
  pickguard_checkbox: 'Pickguard',
  battery_compartment: 'Batteriefach',
  battery_compartment_checkbox: 'Batteriefach',
  spokewheel: 'Spokewheel',
  neck_carbon_rods: 'Carbonfaser-Stäbe',
  locking_tuners: 'Lockingtuner',
};

const NEGATIVE = new Set(['nein', 'false', '0', 'no', 'n/a', '-']);

export function hasReadableSpecValue(value?: string): boolean {
  const trimmed = (value || '').trim();
  return Boolean(trimmed) && !NEGATIVE.has(trimmed.toLowerCase());
}

/** Bezeichnung nur voranstellen, wenn sie nicht schon im Wert steht. */
function withLabel(label: string, value: string): string {
  const term = label.replace(/[:\s]+$/, '');
  return value.toLowerCase().includes(term.toLowerCase()) ? value : `${term}: ${value}`;
}

function withPrefix(prefix: string, value: string): string {
  const term = prefix.replace(/[:\s]+$/, '').toLowerCase();
  return value.toLowerCase().includes(term) ? value : `${prefix}${value}`;
}

function hasTop(values: Record<string, string>): boolean {
  return isCheckedSpecValue(values['body_has_top']) || hasReadableSpecValue(values['body_top']);
}

/** Anzeigetext eines Felds innerhalb einer Zeile, oder null wenn es nichts zu zeigen gibt. */
function partText(key: string, values: Record<string, string>): string | null {
  const value = (values[key] || '').trim();

  // Mit Top gilt das aufgeteilte Finish, das Gesamt-Finish entfaellt (und umgekehrt).
  if ((key === 'finish_body' || key === 'body_surface_treatment') && hasTop(values)) return null;
  // "mit Top" nur, wenn kein Top-Material dasteht
  if (key === 'body_has_top' && hasReadableSpecValue(values['body_top'])) return null;

  // Detailangabe hinter einem Haken steht schon beim Haken
  const controller = CHECKBOX_DETAIL_FIELDS[key];
  if (controller) {
    if (isCheckedSpecValue(values[controller]) || !hasReadableSpecValue(value)) return null;
    return withLabel(YES_TEXT[controller] || FIELD_LABELS[key] || key, value);
  }

  if (!hasReadableSpecValue(value)) return null;

  const yesText = YES_TEXT[key];
  if (yesText) {
    if (!isCheckedSpecValue(value)) return withLabel(yesText, value);
    const detail = (values[DETAIL_FIELD_BY_CHECKBOX[key] || ''] || '').trim();
    return hasReadableSpecValue(detail) ? `${yesText}: ${detail}` : yesText;
  }

  if (key === 'string_count' && /^\d+$/.test(value)) return `${value}-saitig`;
  return value;
}

function partKey(part: LinePart): string {
  return typeof part === 'string' ? part : part.key;
}

export type DatasheetLine = { text: string; strong: boolean };

export type DatasheetRow = {
  label: string;
  /** Beschriftung in der App-Ansicht (Kopfzeile: "Modell & Holz" statt "Body") */
  viewLabel: string;
  /** Kopfzeile des Blocks */
  head: boolean;
  /** Fertiger Text, Zeilen mit \n getrennt; leer wenn nichts ausgefuellt */
  value: string;
  /** Dieselben Zeilen einzeln, mit Fettdruck (Modellname) */
  lines: DatasheetLine[];
  /** Felder dieser Zeile (in Preset-Reihenfolge), fuer das Bearbeiten-Formular */
  keys: string[];
};

export type DatasheetBlock = {
  category: CategoryKey;
  label: string;
  rows: DatasheetRow[];
};

export type DatasheetFooterRow = DatasheetRow & { category: CategoryKey };

const FOOTER_KEYS = new Set(FOOTER_ROWS.flatMap((row) => row.lines.flatMap((l) => l.parts.map(partKey))));

/** Hat dieser Auftragstyp den Block-Aufbau? (Gitarre, Body, Hals) */
export function hasDatasheetLayout(orderType: string): boolean {
  return getCategoriesForOrderType(orderType).every((category) => Boolean(ROWS[category]));
}

function rowLines(def: RowDef, available: Set<string>, values: Record<string, string>, omit: Set<string>): DatasheetLine[] {
  const lines: DatasheetLine[] = [];
  for (const lineDef of def.lines) {
    // Innerhalb einer Teilzeile entdoppeln (Body Finish meist = Body-Finish,
    // gekoppelte Felder). Zwischen Teilzeilen nur ganz gleiche Zeilen: "Oil/Wax"
    // und "Headstock: Oil/Wax" sind zwei Angaben und bleiben beide stehen.
    const seen = new Set<string>();
    const texts: string[] = [];
    for (const part of lineDef.parts) {
      const key = partKey(part);
      if (!available.has(key) || omit.has(key)) continue;
      let text = partText(key, values);
      if (!text) continue;
      if (typeof part !== 'string') text = withPrefix(part.prefix, text);
      const norm = sameText(text);
      if (seen.has(norm)) continue;
      seen.add(norm);
      texts.push(text);
    }
    if (texts.length === 0) continue;
    const joined = texts.join(' · ');
    const text = lineDef.prefix ? withPrefix(lineDef.prefix, joined) : joined;
    // Feedback 04.11.2026: "1 x Toggle, 1 x Volume" (Elektronik-Layout) und
    // "1 x Toggle, 1x Volume" (Elektronik) nur einmal zeigen
    if (lines.some((l) => sameText(l.text) === sameText(text))) continue;
    lines.push({ text, strong: Boolean(lineDef.strong) });
  }
  return lines;
}

/** Vergleichsform: ohne Gross-/Kleinschreibung und Leerzeichen */
function sameText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, '');
}

function rowKeys(def: RowDef, available: Set<string>, order: string[]): string[] {
  const keys = new Set(def.lines.flatMap((l) => l.parts.map(partKey)).filter((k) => available.has(k)));
  return order.filter((k) => keys.has(k));
}

/**
 * Zeilen eines Blocks fuer den Auftragstyp. Felder des Presets, die in keiner
 * Zeile vorkommen, bekommen eine eigene Zeile -- so geht nie etwas verloren.
 */
function rowDefsForCategory(orderType: string, category: CategoryKey): { defs: RowDef[]; fields: string[] } {
  const fields = getFieldsForCategory(orderType, category);
  const available = new Set(fields);
  const defs = (ROWS[category] || []).filter(
    (def) => def.head || def.lines.some((l) => l.parts.some((p) => available.has(partKey(p)))),
  );
  const covered = new Set(defs.flatMap((def) => def.lines.flatMap((l) => l.parts.map(partKey))));
  for (const key of fields) {
    if (covered.has(key) || FOOTER_KEYS.has(key)) continue;
    defs.push({ label: FIELD_LABELS[key] || key, lines: [line(key)] });
  }
  return { defs, fields };
}

/**
 * Fertig aufbereitetes Datenblatt: Bloecke mit Zeilen und die Notizen darunter.
 * Leere Zeilen fallen weg, die Kopfzeile bleibt (sie traegt den Blocknamen);
 * ein Block ganz ohne Angaben faellt weg.
 */
export function buildDatasheetView(
  orderType: string,
  values: Record<string, string>,
  opts: { omitKeys?: string[] } = {},
): { blocks: DatasheetBlock[]; footer: DatasheetFooterRow[] } {
  const omit = new Set(opts.omitKeys || []);
  const blocks: DatasheetBlock[] = [];
  const footer: DatasheetFooterRow[] = [];

  for (const category of getCategoriesForOrderType(orderType)) {
    const { defs, fields } = rowDefsForCategory(orderType, category);
    const available = new Set(fields);
    const toRow = (def: RowDef): DatasheetRow => {
      const lines = rowLines(def, available, values, omit);
      return {
        label: def.label,
        viewLabel: def.viewLabel || def.label,
        head: Boolean(def.head),
        value: lines.map((l) => l.text).join('\n'),
        lines,
        keys: rowKeys(def, available, fields),
      };
    };
    const rows = defs.map(toRow).filter((row) => row.head || row.value);
    if (rows.some((row) => row.value)) {
      blocks.push({ category, label: CATEGORY_LABELS[category], rows });
    }

    for (const def of FOOTER_ROWS) {
      const row = toRow(def);
      if (row.keys.length > 0 && row.value) footer.push({ ...row, category });
    }
  }

  return { blocks, footer };
}

/**
 * Zeilen fuer das Bearbeiten-Formular eines Blocks: dieselben Zeilen wie in der
 * Ansicht, aber mit allen Feldern (auch leeren).
 * "Body Finish" ist im Formular an "Body-Finish" gekoppelt und meist gleich --
 * dann steht es nur einmal da. Weicht es ab (Mail-Vorschlaege schreiben die
 * Felder getrennt: Farbe vs. Oberflaeche), bleiben beide sichtbar.
 */
export function getDatasheetEditRows(
  orderType: string,
  category: CategoryKey,
  values: Record<string, string> = {},
): Array<{ label: string; head: boolean; keys: string[] }> {
  const { defs, fields } = rowDefsForCategory(orderType, category);
  const available = new Set(fields);
  const surface = (values['body_surface_treatment'] || '').trim().toLowerCase();
  const finish = (values['finish_body'] || '').trim().toLowerCase();
  if (available.has('finish_body') && (!surface || surface === finish)) available.delete('body_surface_treatment');
  return defs
    .map((def) => ({ label: def.label, head: Boolean(def.head), keys: rowKeys(def, available, fields) }))
    .filter((row) => row.keys.length > 0);
}

/**
 * Felder des Presets, fuer die es keine eigene Zeile gibt (landen im Notnagel
 * "eine Zeile je Feld"). Soll leer sein -- der Test passt darauf auf.
 */
export function getUnplacedDatasheetFields(orderType: string): string[] {
  return getCategoriesForOrderType(orderType).flatMap((category) => {
    const placed = new Set((ROWS[category] || []).flatMap((d) => d.lines.flatMap((l) => l.parts.map(partKey))));
    return getFieldsForCategory(orderType, category).filter((key) => !placed.has(key) && !FOOTER_KEYS.has(key));
  });
}

/** Notizen-Zeilen fuers Bearbeiten, mit dem Block, zu dem das Feld gehoert. */
export function getDatasheetFooterEditRows(
  orderType: string,
): Array<{ label: string; keys: string[]; category: CategoryKey }> {
  const out: Array<{ label: string; keys: string[]; category: CategoryKey }> = [];
  for (const category of getCategoriesForOrderType(orderType)) {
    const fields = getFieldsForCategory(orderType, category);
    const available = new Set(fields);
    for (const def of FOOTER_ROWS) {
      const keys = rowKeys(def, available, fields);
      if (keys.length > 0) out.push({ label: def.label, keys, category });
    }
  }
  return out;
}
