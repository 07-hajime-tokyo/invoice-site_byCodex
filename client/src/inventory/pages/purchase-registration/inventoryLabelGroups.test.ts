import { expect, it } from "vitest";
import { groupInventoryLabels } from "./inventoryLabelGroups";
import type { LabelView } from "./viewTypes";

const label = (patch: Partial<LabelView> = {}): LabelView => ({ key: "l", labelId: "L1", rawStatus: "stocked", status: "現在庫", title: "Product", printTitle: "Product", category: "", legacyManagementNo: "405_相手_3DSLL", allocationLabel: "405", unitPrice: 100, supplier: { name: "supplier", url: "" }, purchaseDate: "", rowId: 1, itemId: 1, ...patch });

it("counts each physical label once in the right stock group", () => {
  const ebay = label({ labelId: "E001", legacyManagementNo: "ebay_1", unitPrice: 25, inventoryId: 1 });
  const regular = label({ labelId: "R001", unitPrice: 60 });
  const other = label({ labelId: "R002", unitPrice: 40 });
  const groups = groupInventoryLabels([ebay, regular], [{ ...ebay, inventoryId: null }, other]);
  expect(groups.ebayInventoryLabelGroup).toMatchObject({ required: 1, purchaseTotal: 25 });
  expect(groups.inventoryLabelGroup).toMatchObject({ required: 2, purchaseTotal: 100 });
  expect(groupInventoryLabels([], [])).toEqual({ ebayInventoryLabelGroup: null, inventoryLabelGroup: null });
});
