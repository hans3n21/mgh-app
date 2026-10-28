// Zeichnet das Datenblatt im Aufbau der Word-Vorlage: zwei Spalten mit Abstand
// (wie das bisherige PDF), oben Body neben Finish, darunter Hals neben Hardware,
// die Notizen ueber die volle Breite. Optik wie das bisherige Datenblatt-PDF
// (graue Kopfzeilen, feine Linien, 9 pt).
import type { jsPDF } from 'jspdf';
import {
  DATASHEET_LEFT,
  DATASHEET_RIGHT,
  type DatasheetBlock,
  type DatasheetRow,
  type buildDatasheetView,
} from '@/lib/datasheet-layout';
import { getCategoriesForOrderType } from '@/lib/order-presets';

const LABEL_W = 38;
const PAD_X = 2.5;
const FONT = 9;
const HEAD_FONT = 11;
const LINE_H = 3.6;
const MIN_ROW_H = 6;
const MIN_HEAD_H = 7.5;
const PAIR_GAP = 3;
/** Abstand zwischen linker und rechter Spalte -- nicht zu einer Tabelle zusammengewachsen */
const COLUMN_GAP = 6;

type DrawOptions = {
  orderType: string;
  x: number;
  y: number;
  width: number;
  /** Unterkante des Druckbereichs */
  bottomY: number;
  /** Startposition auf Folgeseiten */
  topY: number;
  onAddPage: () => void;
};

type Cell = { labelLines: string[]; valueLines: Array<{ text: string; strong: boolean }>; height: number; head: boolean };

/** Bezeichnung an Bindestrich/Leerzeichen umbrechen ("Tonabnehmer-" / "Fräsungen"). */
function splitLabel(pdf: jsPDF, text: string, maxWidth: number): string[] {
  if (pdf.getTextWidth(text) <= maxWidth) return [text];
  const tokens = text.split(/(?<=[-\s])/);
  const lines: string[] = [];
  let current = '';
  for (const token of tokens) {
    if (current && pdf.getTextWidth(current + token) > maxWidth) {
      lines.push(current.trimEnd());
      current = token;
    } else {
      current += token;
    }
  }
  if (current) lines.push(current.trimEnd());
  return lines;
}

function measure(pdf: jsPDF, row: DatasheetRow, valueWidth: number): Cell {
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(row.head ? HEAD_FONT : FONT);
  const labelLines = splitLabel(pdf, row.head ? row.label : `${row.label}:`, LABEL_W - 2 * PAD_X);
  pdf.setFontSize(FONT);
  // Jede Zeile fuer sich umbrechen -- der Modellname ist fett und damit breiter
  const valueLines = row.lines.flatMap((line) => {
    pdf.setFont('helvetica', line.strong ? 'bold' : 'normal');
    return (pdf.splitTextToSize(line.text, valueWidth - 2 * PAD_X) as string[]).map((text) => ({ text, strong: line.strong }));
  });
  const lines = Math.max(row.head ? 1 : labelLines.length, valueLines.length, 1);
  const height = Math.max(lines * LINE_H + 2.2, row.head ? MIN_HEAD_H : MIN_ROW_H);
  return { labelLines, valueLines, height, head: row.head };
}

function drawCell(pdf: jsPDF, cell: Cell | null, x: number, y: number, height: number, valueWidth: number) {
  const head = cell?.head ?? false;
  if (head) {
    pdf.setFillColor(240, 240, 240);
    pdf.setDrawColor(0, 0, 0);
    pdf.setLineWidth(0.3);
  } else {
    pdf.setDrawColor(200, 200, 200);
    pdf.setLineWidth(0.2);
  }
  const style = head ? 'FD' : 'D';
  pdf.rect(x, y, LABEL_W, height, style);
  pdf.rect(x + LABEL_W, y, valueWidth, height, style);
  if (!cell) return;

  pdf.setTextColor(0, 0, 0);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(head ? HEAD_FONT : FONT);
  const labelBaseline = y + (head ? 5.2 : 4.1);
  cell.labelLines.forEach((text, i) => pdf.text(text, x + PAD_X, labelBaseline + i * LINE_H));

  pdf.setFontSize(FONT);
  const valueBaseline = y + (head ? 4.9 : 4.1);
  cell.valueLines.forEach((line, i) => {
    pdf.setFont('helvetica', line.strong ? 'bold' : 'normal');
    pdf.text(line.text, x + LABEL_W + PAD_X, valueBaseline + i * LINE_H);
  });
}

/** Zeichnet die Bloecke ab opts.y und gibt die Y-Position darunter zurueck. */
export function drawDatasheetBlocks(
  pdf: jsPDF,
  view: ReturnType<typeof buildDatasheetView>,
  opts: DrawOptions,
): number {
  const halfWidth = (opts.width - COLUMN_GAP) / 2;
  const valueWidth = halfWidth - LABEL_W;
  const byCategory = new Map<string, DatasheetBlock>(view.blocks.map((b) => [b.category, b]));

  // Feste Plaetze: Paar i = i-ter linker und i-ter rechter Block des Auftragstyps.
  // Ein leerer Block laesst seine Haelfte frei, statt dass ein anderer nachrutscht.
  const categories = getCategoriesForOrderType(opts.orderType);
  const leftSlots = DATASHEET_LEFT.filter((c) => categories.includes(c));
  const rightSlots = DATASHEET_RIGHT.filter((c) => categories.includes(c));
  const pairCount = Math.max(leftSlots.length, rightSlots.length);

  let y = opts.y;
  const ensureSpace = (height: number) => {
    if (y + height > opts.bottomY) {
      opts.onAddPage();
      y = opts.topY;
    }
  };

  let drewPair = false;
  for (let i = 0; i < pairCount; i++) {
    const left = leftSlots[i] ? byCategory.get(leftSlots[i]) : undefined;
    const right = rightSlots[i] ? byCategory.get(rightSlots[i]) : undefined;
    if (!left && !right) continue;
    if (drewPair) y += PAIR_GAP;
    drewPair = true;

    const rowCount = Math.max(left?.rows.length ?? 0, right?.rows.length ?? 0);
    for (let r = 0; r < rowCount; r++) {
      const leftRow = left?.rows[r];
      const rightRow = right?.rows[r];
      const leftCell = leftRow ? measure(pdf, leftRow, valueWidth) : null;
      const rightCell = rightRow ? measure(pdf, rightRow, valueWidth) : null;
      const height = Math.max(leftCell?.height ?? 0, rightCell?.height ?? 0, MIN_ROW_H);
      ensureSpace(height);
      // Hat ein Block weniger Zeilen als sein Nachbar, bleiben seine Zellen leer (wie in der Vorlage)
      if (left) drawCell(pdf, leftCell, opts.x, y, height, valueWidth);
      if (right) drawCell(pdf, rightCell, opts.x + halfWidth + COLUMN_GAP, y, height, valueWidth);
      y += height;
    }
  }

  // Notizen ueber die volle Breite
  if (view.footer.length > 0) {
    y += PAIR_GAP;
    const footerValueWidth = opts.width - LABEL_W;
    for (const row of view.footer) {
      const cell = measure(pdf, row, footerValueWidth);
      ensureSpace(cell.height);
      drawCell(pdf, cell, opts.x, y, cell.height, footerValueWidth);
      y += cell.height;
    }
  }

  return y;
}
