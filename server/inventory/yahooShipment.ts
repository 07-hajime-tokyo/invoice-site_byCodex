import { z } from "zod";
import { and, desc, eq, inArray, like, or } from "drizzle-orm";
import {
  deliveryHistories as history,
  inventoryItemLabels as labels,
  workLogs,
  type DeliveryHistory,
} from "../../drizzle/schema";
import { todayInJst } from "../../shared/inventorySnapshot";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "./db";
import { correctYahooSheetDates } from "./yahooListingSheet";

export const shippedDay = z
  .string()
  .date()
  .refine(
    d => d >= "2000-01-01" && d <= todayInJst(),
    "発送日は今日以前の実在する日付を指定してください"
  );

export function correctedNumber(no: string, day: string, estimated: boolean) {
  // The date in e.g. 261119落札 is the auction date. Preserve it as a note.
  const suffix = no.replace(/^ヤフオク(?:[0-9]{6}(?=-|$))?(?:-推定)?-?/, "");
  return (
    "ヤフオク" +
    day.slice(2).replaceAll("-", "") +
    (estimated ? "-推定" : "") +
    (suffix ? "-" + suffix : "")
  );
}

const itemsSchema = z
  .array(
    z.object({
      title: z.string(),
      quantity: z.coerce.number().int().positive(),
      labelId: z.string().trim().min(1).nullish(),
      channel: z.string().nullish(),
    })
  )
  .min(1);
export function yahooRow(r: DeliveryHistory) {
  if (r.status !== "success" || r.zaicoDeliveryId != null) return null;
  try {
    if (r.cancelledItemsJson && JSON.parse(r.cancelledItemsJson).length)
      return null;
    const items = itemsSchema.parse(JSON.parse(r.itemsJson));
    if (items.some(i => i.channel && i.channel !== "yahoo-auction"))
      return null;
    if (
      !r.deliveryNo.startsWith("ヤフオク") &&
      !items.every(i => i.channel === "yahoo-auction")
    )
      return null;
    return {
      id: r.id,
      no: r.deliveryNo,
      day: todayInJst(r.createdAt),
      timestamp: r.createdAt.getTime(),
      items,
      quantity: items.reduce((n, i) => n + i.quantity, 0),
      labelIds: items.flatMap(i => (i.labelId ? [i.labelId] : [])),
    };
  } catch {
    return null;
  }
}

async function database() {
  const db = await getDb();
  if (!db) throw new Error("データベースに接続できません");
  return db;
}
const selection = z.object({
  id: z.number().int().positive(),
  no: z.string(),
  timestamp: z.number().int(),
  items: itemsSchema,
});
export const yahooShipmentRouter = router({
  list: protectedProcedure.query(async () => {
    const db = await database();
    const rows = await db
      .select()
      .from(history)
      .where(
        and(
          eq(history.status, "success"),
          or(
            like(history.deliveryNo, "ヤフオク%"),
            like(history.itemsJson, "%yahoo-auction%")
          )
        )
      )
      .orderBy(desc(history.createdAt), desc(history.id));
    return rows.flatMap(r => {
      const row = yahooRow(r);
      return row ? [row] : [];
    });
  }),
  correct: protectedProcedure
    .input(
      z.object({
        selected: z.array(selection).min(1).max(100),
        day: shippedDay,
        estimated: z.boolean(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await database();
      const workerName = (ctx.user.name || ctx.user.email || "担当者").slice(
        0,
        100
      );
      const result = await db.transaction(async tx => {
        const ids = input.selected.map(r => r.id);
        const locked = await tx
          .select()
          .from(history)
          .where(inArray(history.id, ids))
          .orderBy(history.id)
          .for("update");
        if (locked.length !== ids.length)
          throw new Error("出庫履歴が変わりました。再読み込みしてください");
        const qr: string[] = [];
        let historyOnly = 0;
        for (const record of locked) {
          const row = yahooRow(record);
          const old = input.selected.find(s => s.id === record.id);
          if (
            !row ||
            !old ||
            old.no !== row.no ||
            old.timestamp !== row.timestamp ||
            JSON.stringify(old.items) !== JSON.stringify(row.items)
          )
            throw new Error(
              "出庫履歴が変更または取消されています。再読み込みしてください"
            );
          const deliveryNo = correctedNumber(
            row.no,
            input.day,
            input.estimated
          );
          if (deliveryNo.length > 200) throw new Error("出庫Noが長すぎます");
          const shippedAt = new Date(
            record.createdAt.getTime() +
              (Date.parse(input.day) - Date.parse(row.day))
          );
          if (row.labelIds.length) {
            if (
              row.quantity !== row.labelIds.length ||
              row.labelIds.some(id => qr.includes(id))
            )
              throw new Error("QRの重複または数量の不一致があります");
            const found = await tx
              .select()
              .from(labels)
              .where(inArray(labels.labelId, row.labelIds))
              .for("update");
            if (
              found.length !== row.labelIds.length ||
              found.some(
                l =>
                  l.status !== "shipped" ||
                  !l.shippedAt ||
                  (todayInJst(l.shippedAt) !== row.day &&
                    todayInJst(l.shippedAt) !== input.day)
              )
            )
              throw new Error(
                "個体の出庫状態または日付が履歴と一致しません。対象を確認してください"
              );
            qr.push(...row.labelIds);
            await tx
              .update(labels)
              .set({ shippedAt })
              .where(inArray(labels.labelId, row.labelIds));
          } else historyOnly += row.quantity;
          if (row.timestamp === shippedAt.getTime() && row.no === deliveryNo)
            continue;
          await tx
            .update(history)
            .set({ deliveryNo, createdAt: shippedAt })
            .where(eq(history.id, row.id));
          await tx
            .insert(workLogs)
            .values({
              workerName,
              createdBy: workerName,
              sourceType: "yahoo-date-correction",
              sourceId: String(row.id),
              category: "ヤフオク発送日訂正",
              status: "done",
              quantity: 0,
              memo:
                row.no + " " + row.day + " → " + deliveryNo + " " + input.day,
              detailsJson: JSON.stringify({
                oldNo: row.no,
                deliveryNo,
                previous: record.createdAt,
                shippedAt,
                labelIds: row.labelIds,
              }),
            });
        }
        return { qr, historyOnly };
      });
      let synced = 0;
      try {
        synced = await correctYahooSheetDates(result.qr, input.day);
      } catch {
        /* The transaction is committed. Allow retrying just by saving the same date. */
      }
      return {
        historyOnly: result.historyOnly,
        labels: result.qr.length,
        synced,
      };
    }),
});
