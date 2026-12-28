import { expect, it, vi } from "vitest";
import { MySqlDialect } from "drizzle-orm/mysql-core";
const mock = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock("./db", () => ({ getDb: async () => mock }));
import { captureDailySnapshot, combineSnapshots } from "./dailySnapshot";
const inventorySummary = [
  { category: "本体", quantity: 3, unitPrice: 100.5, totalValue: 301.5 },
];
it("merges previous daily reports once and preserves gaps", () => {
  const old = {
    id: 1,
    label: "[日次] 2025-12-01",
    createdAt: new Date(),
    createdBy: "test",
    inventorySummaryJson: JSON.stringify(inventorySummary),
    invoiceListJson: "[]",
  };
  const current = {
    dayKey: "2025-12-03",
    capturedSeconds: String(Date.parse("2025-12-02T23:20:00Z") / 1000),
    capturedBy: "cron",
    totals: JSON.stringify({ totalAmount: 456 }),
  };
  const list = combineSnapshots(
    [current],
    [
      old,
      old,
      { ...old, label: "[日次] 2025-12-03" },
      { ...old, label: "月次" },
    ],
    120
  );
  expect(list[0].createdAt).toEqual(new Date("2025-12-03T08:20:00+09:00"));
  expect(list.map(r => [r.date, r.breakdown?.totalAmount])).toEqual([
    ["2025-12-03", 456],
    ["2025-12-01", 301.5],
  ]);
});
it("uses one JST day key and supports detailed payloads larger than TEXT", async () => {
  const statements: { sql: string; params: unknown[] }[] = [];
  mock.execute.mockImplementation(async q => {
    statements.push(new MySqlDialect().sqlToQuery(q));
    return [{ affectedRows: 1 }];
  });
  const saved = await captureDailySnapshot(
    {
      inventorySummary: Array(2000).fill(inventorySummary[0]),
      invoiceList: [],
    },
    { force: true, capturedAt: new Date("2025-12-01T15:00:00Z") }
  );
  expect(saved.date).toBe("2025-12-02");
  expect(saved.breakdown?.totalAmount).toBe(603000);
  expect(statements[0].sql).toContain("longtext");
  expect(statements[1].sql).toContain("ON DUPLICATE KEY UPDATE");
  expect(String(statements[1].params[4]).length).toBeGreaterThan(65535);
});
