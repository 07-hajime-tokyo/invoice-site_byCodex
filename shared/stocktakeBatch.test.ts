import { expect, it } from "vitest";
import { splitStocktakeCodes } from "./stocktake";
it("accepts concatenated, pasted and scanner input without guessing broken boundaries", () => {
  expect(
    splitStocktakeCodes("aaaaaaaＢＢＢＢＢＢＢ\n B000001,CCCCCCC / DDDDDDD")
  ).toEqual(["AAAAAAA", "BBBBBBB", "B000001", "CCCCCCC", "DDDDDDD"]);
  expect(splitStocktakeCodes("ABCDEFG".repeat(53))).toHaveLength(53);
  expect(() => splitStocktakeCodes("ABCDEFGABC")).toThrow("2件目");
  expect(() => splitStocktakeCodes("ABCDEF GAAAAAAA")).toThrow("1件目");
});
