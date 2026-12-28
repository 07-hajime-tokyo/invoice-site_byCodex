import { describe, expect, it } from "vitest";
import { buildBoxDeclaration } from "./boxDeclaration";

const label = {
  labelId: "AAAAAAA",
  title: "3DS LL 黒",
  assignedInvoiceNo: "406",
  legacyManagementNo: "在庫0814_1",
};
const row = {
  invoiceNo: "406",
  productName: "3DSLL ブラック",
  partner: "マキシム",
  tradeRecordId: 1,
  currency: "ユーロ",
  sellingPrice: 100.1,
};
const choice = {
  labelId: label.labelId,
  invoiceNo: row.invoiceNo,
  tradeRecordId: row.tradeRecordId,
};
describe("FedEx申告明細", () => {
  it("在庫品へのNo指定だけで照合できたら集計し、重複加算しない", () => {
    const stock = { ...label, assignedInvoiceNo: null };
    expect(buildBoxDeclaration([stock], [row]).totals).toEqual([]);
    const result = buildBoxDeclaration(
      [label, { ...stock, labelId: "BBBBBBB" }],
      [row]
    );
    expect(result.lines[0]).toMatchObject({
      quantity: 2,
      estimatedQuantity: 1,
    });
    expect(result.totals).toEqual([
      { quantity: 2, currency: "EUR", amount: 200.2, incomplete: false },
    ]);
  });
  it("品名不一致なら同じNoの明細だけ選択でき、指定と解除で合計を更新する", () => {
    const other = {
      ...row,
      tradeRecordId: 2,
      invoiceNo: "407",
      sellingPrice: 500,
    };
    const labels = [
      { ...label, title: "型番不明", legacyManagementNo: "407_sample" },
    ];
    const unmatched = buildBoxDeclaration(labels, [row, other]);
    expect(unmatched.totals).toEqual([]);
    expect(unmatched.unmatched[0].options.map(o => o.id)).toEqual([1]);
    const selected = buildBoxDeclaration(labels, [row, other], [choice]);
    expect(selected.totals[0]).toMatchObject({ quantity: 1, amount: 100.1 });
    expect(selected.manualMatches[0]).toMatchObject(choice);
    expect(selected.unmatched).toEqual([]);
    expect(buildBoxDeclaration(labels, [row, other], [])).toEqual(unmatched);
  });
  it("同名で単価や通貨が異なる取引明細を混ぜない", () => {
    const rows = [
      row,
      { ...row, tradeRecordId: 2, sellingPrice: 25.2 },
      { ...row, tradeRecordId: 3, currency: "ドル", sellingPrice: 40 },
    ];
    const labels = [
      label,
      { ...label, labelId: "BBBBBBB" },
      { ...label, labelId: "CCCCCCC" },
    ];
    expect(buildBoxDeclaration(labels, rows).unmatched).toHaveLength(3);
    const result = buildBoxDeclaration(
      labels,
      rows,
      labels.map(({ labelId }, i) => ({
        ...choice,
        labelId,
        tradeRecordId: i + 1,
      }))
    );
    expect(result.lines).toHaveLength(3);
    expect(result.totals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          quantity: 2,
          amount: 125.3,
          currency: "EUR",
        }),
        expect.objectContaining({ quantity: 1, amount: 40, currency: "USD" }),
      ])
    );
  });
  it("別Noへの変更や取引明細の削除後は古い明細を再使用しない", () => {
    expect(
      buildBoxDeclaration(
        [{ ...label, assignedInvoiceNo: "407" }],
        [row],
        [choice]
      ).totals
    ).toEqual([]);
    expect(
      buildBoxDeclaration([label], [{ ...row, tradeRecordId: 2 }], [choice])
        .totals
    ).toEqual([]);
  });
  it("単価未登録は未照合で知らせ、別明細なら選択できる", () => {
    const res = buildBoxDeclaration(
      [label],
      [
        { ...row, sellingPrice: null },
        { ...row, tradeRecordId: 2, productName: "Switch" },
      ]
    );
    expect(res.totals).toEqual([]);
    expect(res.unmatched[0].options.map(x => x.available)).toEqual([
      false,
      true,
    ]);
  });
  it("推定可能なNoが複数ある場合は金額を推測しない", () => {
    const result = buildBoxDeclaration(
      [
        label,
        { ...label, labelId: "BBBBBBB", assignedInvoiceNo: "407" },
        { ...label, labelId: "CCCCCCC", assignedInvoiceNo: null },
      ],
      [row, { ...row, invoiceNo: "407", tradeRecordId: 2 }]
    );
    expect(result.unmatched.map(m => m.labelId)).toEqual(["CCCCCCC"]);
    expect(result.totals[0].quantity).toBe(2);
  });
});
