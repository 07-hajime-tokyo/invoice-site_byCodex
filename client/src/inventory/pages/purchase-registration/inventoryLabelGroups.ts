/** 印刷可能な在庫ラベルをグループ別に一度だけ数え、仕入金額を集計する。 */
import { EBAY_GROUP_KEY, EBAY_GROUP_LABEL, isEbayManagementNo } from "./invoiceIdentity";
import { mergeLabelViewsById } from "./labelMerging";
import { INVENTORY_LABEL_GROUP_KEY } from "./shippingRules";
import type { AllocationGroup, LabelView } from "./viewTypes";

function inventoryGroup(key: string, label: string, partner: string, labels: LabelView[]): AllocationGroup | null {
  if (!labels.length) return null;
  return {
    key, label, partner, labels, rows: [], products: [],
    required: labels.length, secured: labels.length, waiting: 0,
    purchaseTotal: labels.reduce((sum, item) => sum + item.unitPrice, 0),
    invoiceOrderQty: labels.length, invoiceDeliveredQty: 0, invoiceRemainingQty: labels.length,
  };
}

export function groupInventoryLabels(current: LabelView[], closed: LabelView[]) {
  const ebay: LabelView[] = [];
  const regular: LabelView[] = [];
  for (const label of mergeLabelViewsById(current, closed)) {
    (isEbayManagementNo(label.legacyManagementNo) ? ebay : regular).push(label);
  }
  return {
    ebayInventoryLabelGroup: inventoryGroup(EBAY_GROUP_KEY, EBAY_GROUP_LABEL, EBAY_GROUP_LABEL, ebay),
    inventoryLabelGroup: inventoryGroup(INVENTORY_LABEL_GROUP_KEY, "在庫一覧", "在庫", regular),
  };
}
