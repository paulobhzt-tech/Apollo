import { expect, it } from "vitest";
import { groupItems } from "./group";

it("groups compatible quantities and keeps distinct sale units separate", () => {
  const product = { name: "Produto", unit_price: 20, options: [], notes: "", cancelled: false };
  const groups = groupItems([
    { ...product, qty: 2 },
    { ...product, sale_unit: "un", qty: 3 },
    { ...product, sale_unit: "kg", qty: 0.25 },
    { ...product, sale_unit: "L", qty: 1.25 },
    { ...product, sale_unit: "kg", qty: 1, cancelled: true },
  ]);

  expect(groups.map(({ sale_unit, qty, total }) => ({ sale_unit, qty, total }))).toEqual([
    { sale_unit: "un", qty: 5, total: 100 },
    { sale_unit: "kg", qty: 0.25, total: 5 },
    { sale_unit: "L", qty: 1.25, total: 25 },
  ]);
});
