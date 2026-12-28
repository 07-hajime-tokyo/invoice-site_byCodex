import {
  invoiceNoFromManagementNo,
  normalizeAssignedInvoiceNo,
} from "../../shared/invoiceKey";

type DeclarationLabel = {
  labelId: string;
  title: string;
  legacyManagementNo: string | null;
  assignedInvoiceNo: string | null;
};
type DeclarationOrder = {
  tradeRecordId: number | null;
  invoiceNo: string;
  partner: string;
  productName: string;
  sellingPrice: number | null;
  currency: string;
};
export type DeclarationMatch = {
  labelId: string;
  invoiceNo: string;
  tradeRecordId: number;
};

export function declarationInvoiceNo(
  label: Pick<DeclarationLabel, "assignedInvoiceNo" | "legacyManagementNo">
) {
  return (
    normalizeAssignedInvoiceNo(label.assignedInvoiceNo) ??
    invoiceNoFromManagementNo(label.legacyManagementNo)
  );
}

function roundPrice(amount: number) {
  return Math.round(amount * 10000) / 10000;
}

function compactShipmentName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[　\s・･_\-ー]/g, "")
    .replace(/ニンテンドー|nintendo/g, "")
    .replace(/カラー/g, "color")
    .trim();
}

/** 取引データの通貨表記（ユーロ・ドル）を、送り状に書く3文字コードへ寄せる。 */
function normalizeDeclarationCurrency(
  value: string | null | undefined
): string {
  const text = String(value ?? "")
    .normalize("NFKC")
    .trim();
  if (!text) return "—";
  const lower = text.toLowerCase();
  if (text.includes("ユーロ") || lower === "eur" || text.includes("€"))
    return "EUR";
  if (text.includes("ドル") || lower === "usd" || text.includes("$"))
    return "USD";
  if (text.includes("円") || lower === "jpy" || text.includes("¥"))
    return "JPY";
  return text;
}

function isRandomShipmentName(value: string): boolean {
  const target = compactShipmentName(value);
  return (
    target.includes("ランダム") ||
    target.includes("random") ||
    target.includes("ramdom")
  );
}

function shipmentModelKey(value: string): string {
  const target = compactShipmentName(value);
  if (/new3ds(ll|xl)|n3ds(ll|xl)/.test(target)) return "new3dsll";
  if (/new2ds(ll|xl)|n2ds(ll|xl)/.test(target)) return "new2dsll";
  if (/new3ds|n3ds/.test(target)) return "new3ds";
  if (/(^|[^a-z])3ds(ll|xl)/.test(target) || target.includes("3dsll"))
    return "3dsll";
  if (target.includes("3ds")) return "3ds";
  if (
    target.includes("vita2000") ||
    target.includes("psvita2000") ||
    target.includes("pch2000")
  )
    return "vita2000";
  if (
    target.includes("vita1000") ||
    target.includes("psvita1000") ||
    target.includes("pch1000") ||
    target.includes("pch1100")
  )
    return "vita1000";
  if (target.includes("switchlite")) return "switchlite";
  if (target.includes("switch")) return "switch";
  if (target.includes("psp3000")) return "psp3000";
  if (target.includes("psp2000")) return "psp2000";
  if (target.includes("psp1000")) return "psp1000";
  if (target.includes("psp")) return "psp";
  if (target.includes("dslite")) return "dslite";
  if (
    target.includes("dsill") ||
    target.includes("dsixl") ||
    /dsi(ll|xl)/.test(target)
  )
    return "dsill";
  if (target.includes("dsi")) return "dsi";
  return target;
}

function shipmentColorTokens(value: string): Set<string> {
  const target = compactShipmentName(value);
  const tokens = new Set<string>();
  const pairs: Array<[string, string]> = [
    ["ブラック", "black"],
    ["黒", "black"],
    ["black", "black"],
    ["ホワイト", "white"],
    ["白", "white"],
    ["white", "white"],
    ["パールホワイト", "white"],
    ["pearlwhite", "white"],
    ["pearl white", "white"],
    ["ブルー", "blue"],
    ["青", "blue"],
    ["blue", "blue"],
    ["レッド", "red"],
    ["ワインレッド", "red"],
    ["赤", "red"],
    ["red", "red"],
    ["winered", "red"],
    ["wine red", "red"],
    ["ピンク", "pink"],
    ["pink", "pink"],
    ["ミント", "mint"],
    ["mint", "mint"],
    ["ライム", "lime"],
    ["lime", "lime"],
    ["グリーン", "green"],
    ["緑", "green"],
    ["green", "green"],
    ["イエロー", "yellow"],
    ["黄色", "yellow"],
    ["yellow", "yellow"],
    ["パープル", "purple"],
    ["紫", "purple"],
    ["purple", "purple"],
    ["アクア", "aqua"],
    ["aqua", "aqua"],
    ["ターコイズ", "turquoise"],
    ["turquoise", "turquoise"],
    ["ラベンダー", "lavender"],
    ["lavender", "lavender"],
    ["シルバー", "silver"],
    ["silver", "silver"],
    ["ゴールド", "gold"],
    ["gold", "gold"],
    ["グレー", "gray"],
    ["gray", "gray"],
    ["grey", "gray"],
    ["カーキ", "khaki"],
    ["khaki", "khaki"],
    ["ブラウン", "brown"],
    ["茶", "brown"],
    ["brown", "brown"],
    ["ダークブラウン", "brown"],
    ["darkbrown", "brown"],
    ["dark brown", "brown"],
    ["オレンジ", "orange"],
    ["orange", "orange"],
    ["メタリック", "metallic"],
    ["metallic", "metallic"],
  ];
  for (const [needle, token] of pairs) {
    if (target.includes(compactShipmentName(needle))) tokens.add(token);
  }
  return tokens;
}

function shipmentProductMatches(
  orderName: string,
  shippedName: string
): boolean {
  const orderModel = shipmentModelKey(orderName);
  const shippedModel = shipmentModelKey(shippedName);
  if (!orderModel || !shippedModel || orderModel !== shippedModel) return false;
  if (isRandomShipmentName(orderName) || isRandomShipmentName(shippedName))
    return true;

  const orderColors = shipmentColorTokens(orderName);
  const shippedColors = shipmentColorTokens(shippedName);
  const orderCompact = compactShipmentName(orderName);
  if (
    orderCompact.includes("other") ||
    orderCompact.includes("その他") ||
    orderCompact.includes("それ以外")
  ) {
    return true;
  }
  if (orderCompact.includes("base") || orderCompact.includes("ベース")) {
    orderColors.delete("base");
  }
  if (orderColors.size === 0 || shippedColors.size === 0) return true;
  for (const color of Array.from(orderColors)) {
    if (color === "metallic") continue;
    if (shippedColors.has(color)) return true;
  }
  return false;
}

function bestRows(rows: DeclarationOrder[], title: string) {
  const exact = rows.filter(
    row => compactShipmentName(row.productName) === compactShipmentName(title)
  );
  if (exact.length) return exact;
  const matches = rows.filter(row =>
    shipmentProductMatches(row.productName, title)
  );
  const specific = matches.filter(
    row => !isRandomShipmentName(row.productName)
  );
  return specific.length ? specific : matches;
}

function declarationOptions(rows: DeclarationOrder[]) {
  return rows.flatMap(row =>
    row.tradeRecordId == null
      ? []
      : [
          {
            id: row.tradeRecordId,
            productName: row.productName,
            unitPrice: row.sellingPrice,
            currency: normalizeDeclarationCurrency(row.currency),
            available: row.sellingPrice != null && Boolean(row.currency.trim()),
          },
        ]
  );
}

export function buildBoxDeclaration(
  labels: DeclarationLabel[],
  orderRows: DeclarationOrder[],
  selections: DeclarationMatch[] = []
) {
  const rowsByInvoice = new Map<string, DeclarationOrder[]>();
  for (const row of orderRows) {
    if (!row.productName.trim()) continue;
    rowsByInvoice.set(row.invoiceNo, [
      ...(rowsByInvoice.get(row.invoiceNo) ?? []),
      row,
    ]);
  }

  type DeclarationLine = {
    key: string;
    invoiceNo: string | null;
    partner: string;
    productName: string;
    quantity: number;
    /** 旧管理番号からインボイスNoを読めず、箱の中の他インボイスから推定した行 */
    estimatedQuantity: number;
    unitPrice: number | null;
    currency: string;
    subtotal: number | null;
  };
  const lineByKey = new Map<string, DeclarationLine>();
  const unmatched: Array<{
    labelId: string;
    title: string;
    invoiceCandidates: string[];
    invoiceNo: string | null;
    reason: string;
    options: ReturnType<typeof declarationOptions>;
  }> = [];
  const manualMatches: Array<{
    labelId: string;
    title: string;
    invoiceNo: string;
    productName: string;
    tradeRecordId: number;
  }> = [];
  const byLabel = new Map(selections.map(row => [row.labelId, row]));
  const invoicesInBox = Array.from(
    new Set(
      labels
        .map(declarationInvoiceNo)
        .filter((value): value is string => Boolean(value))
    )
  );
  for (const label of labels) {
    const { labelId } = label;
    const invoiceNo = declarationInvoiceNo(label);
    const title = label.title.trim();
    const rows = invoiceNo ? (rowsByInvoice.get(invoiceNo) ?? []) : [];
    const saved = byLabel.get(labelId);
    const override = saved && saved.invoiceNo === invoiceNo ? saved : null;
    // 推定時も、箱内の別のインボイスに複数候補があるなら自動で単価を決めない。
    const candidates = invoiceNo
      ? bestRows(rows, title)
      : invoicesInBox.flatMap(no =>
          bestRows(rowsByInvoice.get(no) ?? [], title)
        );
    const matched = override
      ? rows.find(row => row.tradeRecordId === override.tradeRecordId)
      : candidates.length === 1
        ? candidates[0]
        : undefined;
    if (!matched || matched.sellingPrice == null || !matched.currency.trim()) {
      const reason = !invoiceNo
        ? "引当先を特定できません。インボイスNoを指定してください"
        : !rows.length
          ? `取引データにNo.${invoiceNo}の明細がありません`
          : matched
            ? `No.${invoiceNo}の単価または通貨が未登録です`
            : override
              ? "指定した明細がありません。選び直してください"
              : candidates.length > 1
                ? `No.${invoiceNo}に候補が複数あります`
                : `No.${invoiceNo}に一致する商品名がありません`;
      unmatched.push({
        labelId,
        title,
        invoiceNo,
        invoiceCandidates: invoicesInBox.filter(no => no !== invoiceNo),
        reason,
        options: declarationOptions(rows),
      });
      continue;
    }
    if (override)
      manualMatches.push({
        labelId,
        title,
        invoiceNo: matched.invoiceNo,
        productName: matched.productName,
        tradeRecordId: override.tradeRecordId,
      });
    const estimated = !invoiceNo;
    const key = `${matched.invoiceNo}::${matched.tradeRecordId}`;
    const current = lineByKey.get(key);
    if (current) {
      current.quantity += 1;
      if (estimated) current.estimatedQuantity += 1;
      current.subtotal =
        current.unitPrice == null
          ? null
          : roundPrice(current.unitPrice * current.quantity);
      continue;
    }
    lineByKey.set(key, {
      key,
      invoiceNo: matched.invoiceNo,
      partner: matched.partner,
      productName: matched.productName,
      quantity: 1,
      estimatedQuantity: estimated ? 1 : 0,
      unitPrice: matched.sellingPrice,
      currency: normalizeDeclarationCurrency(matched.currency),
      subtotal: matched.sellingPrice,
    });
  }

  const lines = Array.from(lineByKey.values()).sort((a, b) => {
    const invoiceDiff = Number(a.invoiceNo ?? 0) - Number(b.invoiceNo ?? 0);
    return invoiceDiff !== 0
      ? invoiceDiff
      : a.productName.localeCompare(b.productName, "ja");
  });

  const totalsByCurrency = new Map<
    string,
    { currency: string; quantity: number; amount: number; incomplete: boolean }
  >();
  for (const line of lines) {
    const current = totalsByCurrency.get(line.currency) ?? {
      currency: line.currency,
      quantity: 0,
      amount: 0,
      incomplete: false,
    };
    current.quantity += line.quantity;
    if (line.subtotal == null) current.incomplete = true;
    else current.amount = roundPrice(current.amount + line.subtotal);
    totalsByCurrency.set(line.currency, current);
  }

  return {
    lines,
    totals: Array.from(totalsByCurrency.values()),
    unmatched,
    manualMatches,
  };
}
