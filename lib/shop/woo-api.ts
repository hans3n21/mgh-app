// Schmaler Zugang zur WooCommerce-REST-API fuer Lager und Versand.
// Bewusst getrennt von lib/woocommerce.ts (Auftraege -> Shop-Bestellung),
// damit beide Bereiche sich nicht gegenseitig umbauen.

function env(name: string): string {
  const raw = process.env[name];
  const v = typeof raw === 'string' ? raw.trim().replace(/^['"]|['"]$/g, '') : '';
  if (!v) throw new Error(`${name} fehlt`);
  return v;
}

/** Adresse des Shops ohne Schraegstrich am Ende, z. B. fuer Links ins Shop-Backend. */
export function shopBaseUrl(): string {
  return env('WC_BASE_URL').replace(/\/$/, '');
}

function apiBase(namespace = 'wc/v3'): string {
  return `${shopBaseUrl()}/wp-json/${namespace}`;
}

function credentials() {
  return { key: env('WC_CONSUMER_KEY'), secret: env('WC_CONSUMER_SECRET') };
}

export class WooError extends Error {
  constructor(
    message: string,
    public status: number,
    /** Fehlercode von WordPress, z. B. rest_no_route. */
    public code = '',
    /** Meldung des Shops ohne Methode und Pfad. */
    public detail = '',
  ) {
    super(message);
  }
}

type Query = Record<string, string | number | undefined>;

async function request(method: string, path: string, query: Query = {}, body?: unknown, namespace?: string) {
  const { key, secret } = credentials();
  const url = new URL(apiBase(namespace) + path);
  for (const [k, v] of Object.entries(query)) if (v !== undefined) url.searchParams.set(k, String(v));
  const init: RequestInit = {
    method,
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${key}:${secret}`).toString('base64'),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  };
  let res = await fetch(url, init);
  // Manche Hosts verwerfen den Authorization-Header: dann ueber Query-Parameter.
  if (res.status === 401 || res.status === 403) {
    url.searchParams.set('consumer_key', key);
    url.searchParams.set('consumer_secret', secret);
    const rest = { ...(init.headers as Record<string, string>) };
    delete rest.Authorization;
    res = await fetch(url, { ...init, headers: rest });
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let msg = text.slice(0, 300);
    try {
      msg = (JSON.parse(text) as { message?: string }).message || msg;
    } catch {}
    let code = '';
    try {
      code = (JSON.parse(text) as { code?: string }).code || '';
    } catch {}
    throw new WooError(`Shop ${method} ${path}: ${res.status} ${msg}`, res.status, code, msg);
  }
  return res;
}

export async function wooGet<T>(path: string, query: Query = {}): Promise<T> {
  return (await request('GET', path, query)).json() as Promise<T>;
}

export async function wooPost<T>(path: string, body: unknown): Promise<T> {
  return (await request('POST', path, {}, body)).json() as Promise<T>;
}

export async function wooPut<T>(path: string, body: unknown): Promise<T> {
  return (await request('PUT', path, {}, body)).json() as Promise<T>;
}

/**
 * Eigene Shop-Routen der MGH App (Code Snippet im Shop, Namespace wc-mgh/v1).
 * Der Namespace beginnt mit "wc-", damit WooCommerce den API-Schluessel annimmt.
 */
export async function mghShopGet<T>(path: string): Promise<T> {
  return (await request('GET', path, {}, undefined, 'wc-mgh/v1')).json() as Promise<T>;
}

export async function mghShopPost<T>(path: string, body: unknown): Promise<T> {
  return (await request('POST', path, {}, body, 'wc-mgh/v1')).json() as Promise<T>;
}

/** Holt alle Seiten einer Listen-Route (per_page 100). */
export async function wooGetAll<T>(path: string, query: Query = {}): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; page < 200; page++) {
    const res = await request('GET', path, { ...query, per_page: 100, page });
    const data = (await res.json()) as T[];
    out.push(...data);
    const total = Number(res.headers.get('x-wp-totalpages') || '1');
    if (page >= total || data.length === 0) break;
  }
  return out;
}

/** Fuehrt Aufgaben mit begrenzter Parallelitaet aus (schont den Shop-Server). */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
