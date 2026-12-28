import { expect, it } from "vitest";
import { groupCurrentStock } from "./currentStock";
import { buildSnapshotBreakdown } from "../../shared/inventorySnapshot";
it("never treats deleted or already shipped receipts as assigned inventory", () => {
  const item = {
    inventoryId: 1,
    title: "A",
    quantity: 1,
    unitPrice: 100.5,
    totalValue: 100.5,
    category: "本体",
    managementNo: "",
  };
  const receipt = {
    inventoryId: 1,
    cancelled: 0,
    kanriNo: "406_A",
    quantity: 10,
    unitPrice: 9999,
  };
  const current = [item, { ...item, inventoryId: 2, managementNo: "407_B" }];
  const assigned = groupCurrentStock(current, new Set(["406"]), [
    receipt,
    { ...receipt, inventoryId: 2 },
    { ...receipt, inventoryId: 3 },
  ]);
  expect(assigned.get("406")).toEqual([item]);
  const amounts = buildSnapshotBreakdown(current, [
    { invoiceNo: "406", stockItems: assigned.get("406") },
  ]);
  expect(amounts).toMatchObject({
    assignedAmount: 100.5,
    unassignedAmount: 100.5,
    totalAmount: 201,
  });
  expect(groupCurrentStock([], new Set(["406"]), [receipt]).size).toBe(0);
  expect(
    groupCurrentStock([item], new Set(["406"]), [
      receipt,
      { ...receipt, kanriNo: "407_B" },
    ]).size
  ).toBe(0);
});
