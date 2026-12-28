import { describe, expect, it, vi } from "vitest";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import type { TrpcContext } from "../_core/context";
import { router } from "../_core/trpc";
import { getDb } from "./db";
import { setDeclarationMatch } from "./declarationMatches";
import {
  outboundBoxes,
  inventoryItemLabels,
  tradeRecords,
  workLogs,
} from "../../drizzle/schema";

vi.mock("./db", () => ({ getDb: vi.fn() }));
const input = {
  boxCode: "B000002",
  labelId: "ABCDEFG",
  invoiceNo: "406",
  tradeRecordId: 51,
};
const caller = router({ setDeclarationMatch }).createCaller({
  user: { name: "担当者" },
} as TrpcContext);
const dialect = new MySqlDialect();

function database(status = "sealed", assignedInvoiceNo = "406", hasRow = true) {
  const write = vi.fn();
  const log = vi.fn();
  const tx = {
    select: () => ({
      from: (table: unknown) => ({
        where: (condition: SQL) => ({
          for: (lock: string) => {
            expect(lock).toBe("update");
            const params = dialect.sqlToQuery(condition).params;
            if (table === outboundBoxes) {
              expect(params).toEqual([input.boxCode]);
              return [{ id: 2, boxCode: input.boxCode, status }];
            }
            if (table === inventoryItemLabels) {
              expect(params).toEqual([input.labelId, 2]);
              return [{ labelId: input.labelId, assignedInvoiceNo }];
            }
            expect(table).toBe(tradeRecords);
            expect(params).toEqual([51, 406]);
            return hasRow
              ? [{ productName: "3DSLL", price: "100.00", currency: "EUR" }]
              : [];
          },
        }),
      }),
    }),
    execute: (query: SQL) => write(dialect.sqlToQuery(query)),
    insert: (table: unknown) => {
      expect(table).toBe(workLogs);
      return { values: log };
    },
  };
  vi.mocked(getDb).mockResolvedValue({
    execute: async () => [],
    transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
  } as unknown as Awaited<ReturnType<typeof getDb>>);
  return { write, log };
}

describe("申告明細の指定と解除", () => {
  it("箱とラベルに紐づけた取引明細IDを保存し、同じ箱の指定だけ解除する", async () => {
    const { write, log } = database();
    await caller.setDeclarationMatch(input);
    expect(write.mock.calls[0][0]).toMatchObject({
      sql: expect.stringContaining("ON DUPLICATE KEY UPDATE"),
      params: [2, input.labelId, "406", 51, "406", 51],
    });
    await caller.setDeclarationMatch({ ...input, tradeRecordId: null });
    expect(write.mock.calls[1][0]).toMatchObject({
      sql: expect.stringContaining("DELETE FROM"),
      params: [2, input.labelId],
    });
    expect(log).toHaveBeenCalledTimes(2);
  });
  it.each([
    ["shipped", "406", true],
    ["open", "407", true],
    ["sealed", "406", false],
  ] as const)(
    "発送済み・引当先変更・取引明細なしを拒否 %s %s %s",
    async (status, no, hasRow) => {
      const { write, log } = database(status, no, hasRow);
      await expect(caller.setDeclarationMatch(input)).rejects.toThrow();
      expect(write).not.toHaveBeenCalled();
      expect(log).not.toHaveBeenCalled();
    }
  );
});
