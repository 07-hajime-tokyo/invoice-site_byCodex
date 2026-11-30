// Vercel関数の初期化。検証用の接続設定を確定してからアプリを読み込む。
import express from "express";
import { configureStaffPreview, isStaffPreview } from "./staffStaging";

export async function createApiApp() {
  if (isStaffPreview()) {
    try {
      configureStaffPreview(process.env);
    } catch (error) {
      console.error("[staff-staging]", error instanceof Error ? error.message : "Configuration unavailable");
      const unavailable = express();
      unavailable.use((_req, res) => res.status(503).json({ error: "スタッフ検証環境の接続準備中です。" }));
      return unavailable;
    }
  }
  const app = await import("./apiApp");
  return app.createApiApp();
}
