import { knownPartnerCurrency } from "@shared/tradePartnerCurrency";
// EditTradeDialog から抽出した型・純粋関数（逐語移動）

export interface EditFormState {
  month: string;
  partner: string;
  invoiceNo: string;
  paymentDate: string;
  productName: string;
  quantity: string;
  unitPrice: string;
  currency: "ユーロ" | "ドル";
  status: string;
  eurRate: string;
  usdRate: string;
  procurementTotal: string;
  refund: string;
  shippingCost: string;
  customsDuty: string;
}

export type TradeCurrency = EditFormState["currency"];

export function getCurrencyForPartner(partner: string): TradeCurrency | null {
  return knownPartnerCurrency(partner, "form");
}

export function normalizeCurrency(c: string, partner?: string): TradeCurrency {
  const partnerCurrency = getCurrencyForPartner(partner ?? "");
  if (partnerCurrency) return partnerCurrency;
  if (c === "ドル") return "ドル";
  return "ユーロ";
}
