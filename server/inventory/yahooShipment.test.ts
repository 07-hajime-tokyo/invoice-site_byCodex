import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  deliveryHistories,
  inventoryItemLabels,
  workLogs,
  type DeliveryHistory,
} from "../../drizzle/schema";
import type { TrpcContext } from "../_core/context";
const mock = vi.hoisted(() => ({ db: {} as any, sheet: vi.fn() }));
vi.mock("./db", () => ({ getDb: async () => mock.db }));
vi.mock("./yahooListingSheet", () => ({ correctYahooSheetDates: mock.sheet }));
import {
  yahooRow,
  correctedNumber,
  shippedDay,
  yahooShipmentRouter,
} from "./yahooShipment";

const record = {
  id: 1,
  status: "success",
  createdAt: new Date("2025-01-01T15:30:00Z"),
  deliveryNo: "ヤフオク250102-推定",
  itemsJson: JSON.stringify([
    {
      title: "商品",
      quantity: 1,
      labelId: "ABCDEFG",
      channel: "yahoo-auction",
    },
  ]),
} as DeliveryHistory;
const caller = yahooShipmentRouter.createCaller({
  user: { name: "test" },
} as TrpcContext);
const input = {
  day: "2024-12-31",
  estimated: false,
  selected: [yahooRow(record)!],
};
let writes: unknown[];
beforeEach(() => {
  writes = [];
  mock.sheet.mockReset().mockResolvedValue(1);
  mock.db.transaction = async (fn: any) => fn(mock.db);
  mock.db.select = () => ({
    from: (t: unknown) => ({
      where: () => {
        const locked = {
          for: async () =>
            t === deliveryHistories
              ? [record]
              : [{ status: "shipped", shippedAt: record.createdAt }],
        };
        return { ...locked, orderBy: () => locked };
      },
    }),
  });
  mock.db.update = (t: unknown) => ({
    set: (data: unknown) => ({ where: async () => writes.push([t, data]) }),
  });
  mock.db.insert = (t: unknown) => ({
    values: async (data: unknown) => writes.push([t, data]),
  });
});
describe("ヤフオク発送日の訂正", () => {
  it("changes both dates in JST and logs the correction without reducing inventory", async () => {
    expect(await caller.correct(input)).toEqual({
      labels: 1,
      historyOnly: 0,
      synced: 1,
    });
    const date = new Date("2024-12-30T15:30:00Z");
    expect(writes).toEqual([
      [inventoryItemLabels, { shippedAt: date }],
      [deliveryHistories, { createdAt: date, deliveryNo: "ヤフオク241231" }],
      [workLogs, expect.objectContaining({ quantity: 0 })],
    ]);
    expect(mock.sheet).toHaveBeenCalledWith(["ABCDEFG"], input.day);
  });
  it("rejects stale selections and invalid dates before writes", async () => {
    await expect(
      caller.correct({
        ...input,
        selected: [{ ...input.selected[0], timestamp: 1 }],
      })
    ).rejects.toThrow();
    expect(shippedDay.safeParse("2025-02-29").success).toBe(false);
    expect(shippedDay.safeParse("2999-01-01").success).toBe(false);
    expect(writes).toHaveLength(0);
    expect(mock.sheet).not.toHaveBeenCalled();
  });
  it("does not present non-Yahoo or cancelled records", () => {
    expect(
      yahooRow({
        ...record,
        deliveryNo: "FedEx",
        itemsJson: '[{"title":"A","quantity":1}]',
      })
    ).toBeNull();
    expect(yahooRow({ ...record, cancelledItemsJson: "[{}]" })).toBeNull();
    expect(
      correctedNumber("ヤフオク250102-推定-未対策8台", "2024-12-31", true)
    ).toBe("ヤフオク241231-推定-未対策8台");
    expect(
      correctedNumber("ヤフオク241119落札-ヘッド", "2024-11-22", false)
    ).toBe("ヤフオク241122-241119落札-ヘッド");
  });
  it("reports a sheet failure separately from a committed edit", async () => {
    mock.sheet.mockRejectedValueOnce(new Error("timeout"));
    expect(await caller.correct(input)).toEqual({
      labels: 1,
      historyOnly: 0,
      synced: 0,
    });
  });
});
