import { invoiceNoFromDeliveryNo } from "../../shared/invoiceKey";

type CurrentRow = {
  inventoryId: number;
  managementNo: string;
  title: string;
  quantity: number;
  unitPrice: number | null;
  category: string;
};
type Receipt = {
  inventoryId: number | null;
  cancelled: number;
  kanriNo: string | null;
};

/** Receipts are evidence of the destination only. They cannot create stock. */
export function groupCurrentStock(
  current: CurrentRow[],
  openPaid: Set<string>,
  receipts: Receipt[]
) {
  const destinations = new Map<number, Set<string>>();
  for (const r of receipts) {
    if (r.cancelled !== 0 || !r.inventoryId) continue;
    const invoice = invoiceNoFromDeliveryNo(r.kanriNo?.split(",")[0]);
    if (!invoice) continue;
    const ids = destinations.get(r.inventoryId) ?? new Set<string>();
    ids.add(invoice);
    destinations.set(r.inventoryId, ids);
  }
  const result = new Map<string, CurrentRow[]>();
  for (const row of current) {
    if (row.quantity <= 0) continue;
    const prior = destinations.get(row.inventoryId);
    const invoice =
      invoiceNoFromDeliveryNo(row.managementNo) ??
      (prior?.size === 1 ? [...prior][0] : null);
    if (!invoice || !openPaid.has(invoice)) continue;
    const rows = result.get(invoice) ?? [];
    rows.push(row);
    result.set(invoice, rows);
  }
  return result;
}
