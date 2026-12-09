// DHL-Label ueber den Shop-Zusatz scripts/shop/mgh-dhl-label.php (Code Snippet).
// Der Zusatz ruft das Plugin "DHL Shipping Germany for WooCommerce" auf.
import type { LabelState } from './types';
import { mghShopGet, mghShopPost, WooError } from './woo-api';

/** Ist der Shop-Zusatz (noch) nicht eingebaut? */
export function isSnippetMissing(e: unknown) {
  return e instanceof WooError && e.status === 404 && e.code === 'rest_no_route';
}

export async function getLabelState(orderId: number): Promise<LabelState> {
  return mghShopGet<LabelState>(`/dhl/${orderId}`);
}

export async function createLabel(orderId: number, product: string, weight: number): Promise<LabelState & { created: boolean }> {
  return mghShopPost(`/dhl/${orderId}/label`, { product, weight });
}

export async function getLabelPdf(orderId: number): Promise<{ filename: string; pdf: Buffer }> {
  const data = await mghShopGet<{ filename: string; pdf: string }>(`/dhl/${orderId}/pdf`);
  return { filename: data.filename, pdf: Buffer.from(data.pdf, 'base64') };
}
