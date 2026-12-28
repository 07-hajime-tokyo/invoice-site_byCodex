import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import {
  inventoryItemLabels,
  outboundBoxes,
  tradeRecords,
  workLogs,
} from "../../drizzle/schema";
import { protectedProcedure } from "../_core/trpc";
import { getDb } from "./db";
import { declarationInvoiceNo, type DeclarationMatch } from "./boxDeclaration";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
let ready: Promise<void> | undefined;
// 申告用の対応だけを保存し、元の取引の単価や在庫・出庫履歴は変更しない。
export async function ensureDeclarationMatches(db: Db) {
  ready ??= db
    .execute(
      sql`CREATE TABLE IF NOT EXISTS inventory_box_declaration_matches (
    box_id int NOT NULL,
    label_id varchar(7) NOT NULL,
    invoice_no varchar(10) NOT NULL,
    trade_record_id int NOT NULL,
    PRIMARY KEY (box_id, label_id)
  )`
    )
    .then(() => undefined)
    .catch(error => {
      ready = undefined;
      throw error;
    });
  await ready;
}

export async function readDeclarationMatches(db: Db, boxId: number) {
  await ensureDeclarationMatches(db);
  const [rows] =
    await db.execute(sql`SELECT label_id AS labelId, invoice_no AS invoiceNo,
    trade_record_id AS tradeRecordId FROM inventory_box_declaration_matches WHERE box_id=${boxId}`);
  return rows as unknown as DeclarationMatch[];
}

export function clearDeclarationMatch(boxId: number, labelId: string) {
  return sql`DELETE FROM inventory_box_declaration_matches WHERE box_id=${boxId} AND label_id=${labelId}`;
}

export const setDeclarationMatch = protectedProcedure
  .input(
    z.object({
      boxCode: z.string().trim().min(1).max(16),
      labelId: z.string().length(7),
      invoiceNo: z.string().regex(/^\d{1,5}$/),
      tradeRecordId: z.number().int().positive().nullable(),
    })
  )
  .mutation(async ({ input, ctx }) => {
    const db = await getDb();
    if (!db) throw new Error("在庫データベースに接続できません");
    await ensureDeclarationMatches(db);
    const { labelId, invoiceNo, tradeRecordId } = input;
    const worker = (ctx.user.name || ctx.user.email || "出荷担当").slice(
      0,
      100
    );
    return db.transaction(async tx => {
      const [box] = await tx
        .select()
        .from(outboundBoxes)
        .where(eq(outboundBoxes.boxCode, input.boxCode))
        .for("update");
      if (!box || box.discardedAt || box.status === "shipped")
        throw new Error("開封中または封箱済みの箱で指定してください");
      const [label] = await tx
        .select()
        .from(inventoryItemLabels)
        .where(
          and(
            eq(inventoryItemLabels.labelId, labelId),
            eq(inventoryItemLabels.outboundBoxId, box.id)
          )
        )
        .for("update");
      if (!label || declarationInvoiceNo(label) !== invoiceNo)
        throw new Error(
          "箱の中身または引当先が変わりました。再読み込みしてください"
        );
      if (tradeRecordId === null) {
        await tx.execute(clearDeclarationMatch(box.id, label.labelId));
      } else {
        const [row] = await tx
          .select({
            productName: tradeRecords.productName,
            price: tradeRecords.unitPrice,
            currency: tradeRecords.currency,
          })
          .from(tradeRecords)
          .where(
            and(
              eq(tradeRecords.id, tradeRecordId),
              eq(tradeRecords.no, Number(invoiceNo))
            )
          )
          .for("update");
        if (
          !row?.productName?.trim() ||
          !Number(row.price) ||
          !row.currency?.trim()
        )
          throw new Error(
            "指定したインボイスの品名・単価・通貨を確認してください"
          );
        await tx.execute(sql`INSERT INTO inventory_box_declaration_matches (box_id,label_id,invoice_no,trade_record_id)
        VALUES (${box.id},${label.labelId},${invoiceNo},${tradeRecordId})
        ON DUPLICATE KEY UPDATE invoice_no=${invoiceNo},trade_record_id=${tradeRecordId}`);
      }
      const now = new Date();
      await tx
        .insert(workLogs)
        .values({
          workerName: worker,
          createdBy: worker,
          category: "FedEx申告明細の指定",
          startedAt: now,
          endedAt: now,
          sourceType: "box-declaration",
          sourceId: box.boxCode,
          detailsJson: JSON.stringify(input),
          memo: `${box.boxCode} / ${labelId} / No.${invoiceNo} / ${tradeRecordId === null ? "指定解除" : "明細 #" + tradeRecordId}`,
        });
      return { labelId, tradeRecordId };
    });
  });
