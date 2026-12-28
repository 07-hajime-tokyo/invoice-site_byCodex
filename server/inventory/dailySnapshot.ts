import {
  buildDailySnapshotLabel,
  buildSnapshotBreakdown,
  parseDailySnapshotDate,
  todayInJst,
  type SnapshotBreakdown,
  type SnapshotInventoryRow,
  type SnapshotInvoiceRow,
} from "@shared/inventorySnapshot";
import { getDb, getMonthlyReports } from "./db";
import { desc, like, sql } from "drizzle-orm";
import { monthlyReports } from "../../drizzle/schema";

export type SnapshotPreviewData = {
  inventorySummary: SnapshotInventoryRow[];
  invoiceList: SnapshotInvoiceRow[];
};

export type CaptureResult =
  | { saved: true; date: string; id: number; breakdown: SnapshotBreakdown }
  | {
      saved: false;
      date: string;
      reason: "already_exists";
      breakdown?: undefined;
    };

// Old reports stored both payloads as TEXT (64 KiB each). Keep them readable
// without changing the monthly report schema, and read only totals for new days.
export const dailyDDL = sql`CREATE TABLE IF NOT EXISTS inventory_daily_snapshots (
  snapshot_day varchar(10) PRIMARY KEY,
  captured_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  captured_by varchar(200) NOT NULL,
  breakdown_json longtext NOT NULL,
  detail_json longtext NOT NULL
)`;
let ready: Promise<void> | undefined;
async function database() {
  const db = await getDb();
  if (!db) throw new Error("在庫データベースに接続できません");
  ready ??= db
    .execute(dailyDDL)
    .then(() => undefined)
    .catch(e => {
      ready = undefined;
      throw e;
    });
  await ready;
  return db;
}

type DailyRow = {
  dayKey: string;
  capturedSeconds: string | number;
  capturedBy: string;
  totals: string;
};
type LegacyRow = {
  id: number;
  label: string | null;
  createdBy: string | null;
  createdAt: Date;
  inventorySummaryJson: string | null;
  invoiceListJson: string | null;
};
export function combineSnapshots(
  current: DailyRow[],
  legacy: LegacyRow[],
  limit: number
) {
  const rows = new Map<
    string,
    {
      id: number;
      date: string;
      createdBy: string | null;
      createdAt: Date | string;
      breakdown: SnapshotBreakdown | null;
    }
  >();
  for (const row of current) {
    const date = row.dayKey;
    let breakdown: SnapshotBreakdown | null = null;
    try {
      breakdown = JSON.parse(row.totals);
    } catch {
      /* show unreadable day */
    }
    rows.set(date, {
      id: Number(date.replaceAll("-", "")),
      date,
      createdBy: row.capturedBy,
      // Raw timestamp strings carry no offset. Return an instant to the browser.
      createdAt: new Date(Number(row.capturedSeconds) * 1000),
      breakdown,
    });
  }
  for (const row of legacy) {
    const date = parseDailySnapshotDate(row.label);
    if (!date || rows.has(date)) continue;
    let breakdown: SnapshotBreakdown | null = null;
    try {
      breakdown = buildSnapshotBreakdown(
        JSON.parse(row.inventorySummaryJson ?? "null"),
        JSON.parse(row.invoiceListJson ?? "[]")
      );
    } catch {
      /* show unreadable day */
    }
    rows.set(date, {
      id: row.id,
      date,
      createdBy: row.createdBy,
      createdAt: row.createdAt,
      breakdown,
    });
  }
  return Array.from(rows.values())
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}

export async function listDailySnapshots(limit = 120) {
  if (!(await getDb()))
    return combineSnapshots([], await getMonthlyReports(400), limit);
  const db = await database();
  const [rows] = await db.execute(
    sql`SELECT snapshot_day AS dayKey,UNIX_TIMESTAMP(captured_at) AS capturedSeconds,captured_by AS capturedBy,breakdown_json AS totals FROM inventory_daily_snapshots ORDER BY snapshot_day DESC LIMIT ${limit}`
  );
  const current = rows as unknown as DailyRow[];
  const legacy =
    current.length >= limit
      ? []
      : await db
          .select()
          .from(monthlyReports)
          .where(like(monthlyReports.label, buildDailySnapshotLabel("%")))
          .orderBy(desc(monthlyReports.label), desc(monthlyReports.id))
          .limit(limit);
  return combineSnapshots(current, legacy, limit);
}

export async function captureDailySnapshot(
  preview: SnapshotPreviewData,
  options: {
    force?: boolean;
    createdBy?: string | null;
    capturedAt?: Date;
  } = {}
): Promise<CaptureResult> {
  const db = await database();
  const capturedAt = options.capturedAt ?? new Date();
  const date = todayInJst(capturedAt);
  const breakdown = buildSnapshotBreakdown(
    preview.inventorySummary,
    preview.invoiceList
  );
  const author = (options.createdBy || "daily-snapshot").slice(0, 200);
  // A scheduled evening capture supersedes an earlier manual capture.
  // Never allow a slower concurrent request to restore an older snapshot.
  const conflict = options.force
    ? sql`ON DUPLICATE KEY UPDATE
    captured_by=IF(captured_at<=VALUES(captured_at),VALUES(captured_by),captured_by),
    breakdown_json=IF(captured_at<=VALUES(captured_at),VALUES(breakdown_json),breakdown_json),
    detail_json=IF(captured_at<=VALUES(captured_at),VALUES(detail_json),detail_json),
    captured_at=GREATEST(captured_at,VALUES(captured_at))`
    : sql`ON DUPLICATE KEY UPDATE snapshot_day=snapshot_day`;
  const [result] = await db.execute(sql`INSERT INTO inventory_daily_snapshots
    (snapshot_day,captured_at,captured_by,breakdown_json,detail_json)
    VALUES (${date},${capturedAt},${author},${JSON.stringify(breakdown)},${JSON.stringify(preview)}) ${conflict}`);
  if (!Number((result as { affectedRows?: number }).affectedRows))
    return { saved: false, date, reason: "already_exists" };
  return { saved: true, date, id: Number(date.replaceAll("-", "")), breakdown };
}
