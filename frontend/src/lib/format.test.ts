import { describe, expect, it } from "vitest";
import { formatSaleQuantity } from "./format";

describe("sale quantities", () => {
  it("labels legacy unit sales", () => {
    expect(formatSaleQuantity(2)).toBe("2 un.");
  });

  it("formats fractional weights and volumes using Brazilian separators", () => {
    expect(formatSaleQuantity(1.25, "kg")).toBe("1,250 kg");
    expect(formatSaleQuantity(0.0125, "kg")).toBe("0,0125 kg");
    expect(formatSaleQuantity(1.5, "L")).toBe("1,5 L");
  });
});
