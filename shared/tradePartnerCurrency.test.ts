import { describe, expect, it } from "vitest";
import { knownPartnerCurrency } from "./tradePartnerCurrency";

describe("knownPartnerCurrency", () => {
  it("recognizes the same aliases in forms and stored records", () => {
    for (const usage of ["form", "stored"] as const) {
      expect(knownPartnerCurrency("  LuCa  ", usage)).toBe("ユーロ");
      expect(knownPartnerCurrency("サミー", usage)).toBe("ドル");
      expect(knownPartnerCurrency(undefined, usage)).toBeNull();
    }
  });
  it("retains the historical euro override only for stored trades", () => {
    expect(knownPartnerCurrency("Hennes Kamusien", "form")).toBeNull();
    expect(knownPartnerCurrency("Hennes Kamusien", "stored")).toBe("ユーロ");
  });
});
