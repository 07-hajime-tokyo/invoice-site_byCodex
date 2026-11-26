/** 取引先名から判別できる通貨。フォームと旧取引の保存時の扱いは呼び出し元が選ぶ。 */
export const HIDDEN_TRADE_PARTNER = "hennes kamusien";

const euroPartners = ["ルカ", "luca", "サイモン", "simon", "マキシム", "maxim", "ネレ", "nele"];
const dollarPartners = ["サミー", "samee", "デボン", "devon"];

export function knownPartnerCurrency(
  partner: string | null | undefined,
  usage: "form" | "stored",
): "ユーロ" | "ドル" | null {
  const name = (partner ?? "").trim().toLowerCase();
  if (euroPartners.some(alias => name.includes(alias))) return "ユーロ";
  if (usage === "stored" && name.includes(HIDDEN_TRADE_PARTNER)) return "ユーロ";
  if (dollarPartners.some(alias => name.includes(alias))) return "ドル";
  return null;
}
