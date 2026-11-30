import { expect, it } from "vitest";
import { searchProducts } from "./product-search";
import type { Product } from "./types";
const products = [
  { id: "1", name: "Porção de pão", code: "P01", category_id: "food", active: true },
  { id: "2", name: "Chopp P01 especial", code: "C01", category_id: "drink", active: true },
  { id: "3", name: "Antigo", code: "OLD", category_id: "food", active: false },
] as Product[];
it("adds the scanned exact code even with another category selected", () => {
  expect(searchProducts(products, "drink", " p01 ").map(p => p.id)).toEqual(["1"]);
});
it("finds names without accents and respects category filters", () => {
  expect(searchProducts(products, "all", "porcao").map(p => p.id)).toEqual(["1"]);
  expect(searchProducts(products, "drink", "porcao")).toEqual([]);
});
it("never returns inactive scanned products", () => {
  expect(searchProducts(products, "all", "OLD")).toEqual([]);
});

it("favorites narrow browsing but never block a scanned exact code", () => {
  expect(searchProducts(products, "all", "", ["2", "3"]).map(p => p.id)).toEqual(["2"]);
  expect(searchProducts(products, "drink", "p01", ["2"]).map(p => p.id)).toEqual(["1"]);
  expect(searchProducts(products, "all", "", [])).toEqual([]);
});

it("matches a dedicated barcode with leading zeros across category and favorites filters", () => {
  const catalog = [{ ...products[0], barcode: "001234567890" }, products[1]];
  expect(searchProducts(catalog, "drink", " 001234567890 ", ["2"]).map(p => p.id)).toEqual(["1"]);
  expect(searchProducts(catalog, "food", "1234567890").map(p => p.id)).toEqual(["1"]);
});

it("returns all exact matches when a barcode collides with another product's PLU", () => {
  const catalog = [{ ...products[0], barcode: "C01" }, products[1]];
  expect(searchProducts(catalog, "all", "C01").map(p => p.id)).toEqual(["1", "2"]);
});
