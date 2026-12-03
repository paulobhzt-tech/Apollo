import { describe, expect, it } from "vitest";
import { formatSaleQuantity, saleSubtotalCents } from "./format";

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
describe("sale subtotal", () => {
  it("adds fractional lines before rounding to cents", () => {
    expect(saleSubtotalCents(Array.from({ length: 3 }, () => ({ qty: 0.3333, unitPrice: 10 })))).toBe(1000);
  });

  it("rounds half a cent up", () => {
    expect(saleSubtotalCents([{ qty: 0.005, unitPrice: 1 }])).toBe(1);
  });
});
