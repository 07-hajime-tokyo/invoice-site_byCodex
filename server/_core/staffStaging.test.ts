// スタッフ確認用Previewが本番接続や対象外の操作を受け付けないことを検査する。
import { describe, expect, it } from "vitest";
import { checkStaffProcedure, configureStaffPreview, isStaffPreview } from "./staffStaging";

function preview(): Record<string, string> {
  return {
    VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_REF: "staging",
    STAFF_STAGING_DATABASE_URL: "mysql://example.stg_app:test@gateway.example.tidbcloud.com:4000/invoice_staging",
    STAFF_STAGING_JWT_SECRET: "x".repeat(40),
    DATABASE_URL: "mysql://other.invalid/live",
    JWT_SECRET: "existing-session-secret",
    GAS_WEBHOOK_SECRET: "example",
    LOCAL_AUTH_BYPASS: "true",
  };
}

describe("staff Preview", () => {
  it("keeps ordinary deployments on their normal entry point and closes ambiguous previews", () => {
    expect(isStaffPreview({ VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "main" })).toBe(false);
    expect(isStaffPreview({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "other" })).toBe(false);
    expect(isStaffPreview({ VERCEL_ENV: "preview" })).toBe(true);
    expect(() => configureStaffPreview({ ...preview(), VERCEL_GIT_COMMIT_REF: "" })).toThrow();
    expect(() => configureStaffPreview({ ...preview(), VERCEL_ENV: "production" })).toThrow();
  });
  it("uses the dedicated account, SSL and signing key before loading the application", () => {
    const env = preview();
    configureStaffPreview(env);
    expect(env.DATABASE_URL).toBe(env.STAFF_STAGING_DATABASE_URL);
    expect(env.JWT_SECRET).toBe(env.STAFF_STAGING_JWT_SECRET);
    expect(env.DATABASE_SSL_REJECT_UNAUTHORIZED).toBe("1");
    expect(env.GAS_WEBHOOK_SECRET).toBeUndefined();
    expect(env.LOCAL_AUTH_BYPASS).toBe("false");
  });
  it.each(["", "mysql://other.invalid/live", preview().STAFF_STAGING_DATABASE_URL.replace("stg_app", "root"),
    preview().STAFF_STAGING_DATABASE_URL.replace("invoice_staging", "production"),
    preview().STAFF_STAGING_DATABASE_URL + "?ssl=false"])("rejects a different or missing DB", database => {
    expect(() => configureStaffPreview({ ...preview(), STAFF_STAGING_DATABASE_URL: database })).toThrow();
  });
  it("rejects reused and missing session keys", () => {
    const env = preview();
    expect(() => configureStaffPreview({ ...env, JWT_SECRET: env.STAFF_STAGING_JWT_SECRET })).toThrow();
    expect(() => configureStaffPreview({ ...env, STAFF_STAGING_JWT_SECRET: "" })).toThrow();
  });
  it("also accepts a dedicated staff account in the staging database", () => {
    const env = preview();
    env.STAFF_STAGING_DATABASE_URL = env.STAFF_STAGING_DATABASE_URL.replace(".stg_app:", ".stg_staff:");
    expect(() => configureStaffPreview(env)).not.toThrow();
  });
  it("requires login for stock operations and limits signed-in requests to the review flow", () => {
    expect(() => checkStaffProcedure("authGate.checkVerified", false)).not.toThrow();
    expect(() => checkStaffProcedure("inventory.orderManagement.receivePurchaseLabel", false)).toThrow();
    expect(() => checkStaffProcedure("inventory.orderManagement.receivePurchaseLabel", true)).not.toThrow();
    expect(() => checkStaffProcedure("trade.syncToSheet", true)).toThrow();
  });
});
