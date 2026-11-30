// スタッフ確認用Previewの接続先と、入庫確認で実行できる操作を定義する。
import { TRPCError } from "@trpc/server";
import { UNAUTHED_ERR_MSG } from "@shared/const";

type Environment = Record<string, string | undefined>;

export function isStaffPreview(env: Environment = process.env) {
  return env.VERCEL_GIT_COMMIT_REF === "staging" ||
    (env.VERCEL_ENV === "preview" && !env.VERCEL_GIT_COMMIT_REF);
}

export function configureStaffPreview(env: Environment) {
  if (env.VERCEL_ENV !== "preview" || env.VERCEL_GIT_COMMIT_REF !== "staging") {
    throw new Error("Staff staging requires the staging Preview deployment");
  }
  const database = env.STAFF_STAGING_DATABASE_URL;
  let url: URL;
  try {
    url = new URL(database ?? "");
  } catch {
    throw new Error("Staff staging database is not configured");
  }
  if (url.protocol !== "mysql:" || !url.hostname.endsWith(".tidbcloud.com") ||
      url.port !== "4000" || url.pathname !== "/invoice_staging" ||
      !/^[a-zA-Z0-9_-]+\.(stg_app|stg_staff)$/.test(url.username) || !url.password || url.search || url.hash) {
    throw new Error("Staff staging requires the dedicated TiDB application account");
  }
  const secret = env.STAFF_STAGING_JWT_SECRET;
  if (!secret || secret.length < 32 || secret === env.JWT_SECRET) {
    throw new Error("Staff staging requires its own session secret");
  }
  // 一部の連携キーは既存のPreview全体に設定されている。検証APIには渡さない。
  for (const key of Object.keys(env)) {
    if (/^(GOOGLE_|GAS_|EBAY_|RECEIPT_ACK_|BUILT_IN_FORGE_|AWS_ACCESS_KEY|AWS_SECRET_ACCESS|AWS_SESSION_TOKEN)/.test(key) ||
        ["CRON_SECRET", "GEMINI_API_KEY", "FORGE_API_KEY", "INVOICE_SITE_PROXY_KEY", "GITHUB_CSV_TOKEN",
          "LOCAL_DUMP_SQL", "MERUKANRI_CSV_URL", "OAUTH_SERVER_URL"].includes(key)) delete env[key];
  }
  Object.assign(env, {
    DATABASE_URL: database, DATABASE_SSL: "1", DATABASE_SSL_REJECT_UNAUTHORIZED: "1",
    JWT_SECRET: secret, LOCAL_AUTH_BYPASS: "false",
    RUN_RUNTIME_SCHEMA_CHECK: "0", RUN_INVENTORY_ONE_TIME_REPAIRS: "0",
  });
}

const loginProcedures = new Set(["authGate.checkVerified", "authGate.loginWithEmail", "auth.me"]);
const inboundProcedures = new Set([
  "auth.logout", "inventory.auth.me", "trade.listFromDb", "trade.getFilterOptions",
  "inventory.zaico.getPurchasesWithCategoryPage", "inventory.zaico.getPurchasesWithCategory",
  "inventory.zaico.getInventories", "inventory.zaico.getCategories", "inventory.zaico.getOperators",
  "inventory.orderManagement.getPurchaseRegistrationInvoices", "inventory.orderManagement.getInvoiceProducts",
  "inventory.orderManagement.receivePurchaseLabel", "inventory.inboundDesk.receivedLabelsOn",
]);

export function checkStaffProcedure(path: string, signedIn: boolean) {
  if (loginProcedures.has(path)) return;
  if (!signedIn) throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  if (!inboundProcedures.has(path)) throw new TRPCError({
    code: "FORBIDDEN", message: "この検証版では入庫確認の操作が利用できます。",
  });
}
