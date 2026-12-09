// Label-Druck am Hauptrechner: Der Zebra GK420d haengt per USB an dem Rechner,
// auf dem die App laeuft. Gedruckt wird ueber scripts/print-pdf.ps1 (ohne
// Zusatzprogramme, nur Windows-Bordmittel).
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SCRIPT = path.join(process.cwd(), 'scripts', 'print-pdf.ps1');

function runScript(args: string[], timeoutMs = 60_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, ...args],
      { timeout: timeoutMs, windowsHide: true },
      (err, stdout, stderr) => {
        if (err) {
          const detail = (stderr || '').split(/\r?\n/).find((l) => l.trim()) || err.message;
          reject(new Error(detail.trim()));
        } else resolve(stdout);
      },
    );
  });
}

let cachedPrinter: { name: string | null; at: number } | null = null;

/**
 * Name des Label-Druckers: LABEL_PRINTER aus der Umgebung, sonst der erste
 * Drucker mit "GK420" oder "ZDesigner" im Namen (auch als Freigabe
 * \RECHNER\ZDesigner GK420d). null, wenn keiner da ist.
 */
export async function findLabelPrinter(): Promise<string | null> {
  const configured = process.env.LABEL_PRINTER?.trim();
  if (configured) return configured;
  if (process.platform !== 'win32') return null;
  if (cachedPrinter && Date.now() - cachedPrinter.at < 5 * 60_000) return cachedPrinter.name;
  try {
    const out = await runScript(['-List'], 20_000);
    const names = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const name = names.find((n) => /gk420/i.test(n)) || names.find((n) => /zdesigner/i.test(n)) || null;
    cachedPrinter = { name, at: Date.now() };
    return name;
  } catch {
    return null;
  }
}

/** Druckt ein PDF auf den Label-Drucker. Wirft mit verstaendlicher Meldung. */
export async function printLabel(pdf: Buffer, name: string): Promise<string> {
  if (process.platform !== 'win32') throw new Error('Drucken geht nur, wenn die App unter Windows läuft.');
  const printer = await findLabelPrinter();
  if (!printer) throw new Error('Kein Label-Drucker gefunden (ZDesigner GK420d).');
  const file = path.join(os.tmpdir(), `mgh-label-${name.replace(/[^\w.-]/g, '_')}-${Date.now()}.pdf`);
  await fs.writeFile(file, pdf);
  try {
    await runScript(['-Pdf', file, '-Printer', printer]);
    return printer;
  } finally {
    fs.unlink(file).catch(() => {});
  }
}
