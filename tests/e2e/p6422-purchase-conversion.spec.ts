import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

test("registra 750 g como 0,75 kg mantendo o custo e o lote", async ({ page }, info) => {
  await page.goto("/login");
  await signInFixture(page);
  await page.goto("/estoque");
  await page.getByTestId("tab-compras").click();
  await page.getByTestId("purchase-supplier").click();
  await page.getByRole("option", { name: "Fornecedor fictício" }).click();
  await page.getByTestId("purchase-ingredient").click();
  await page.getByRole("option", { name: "Porcao P41 (kg)" }).click();
  if (process.env.APOLLO_P6422_BASELINE === "1") {
    await page.screenshot({ path: info.outputPath("compra-antes.png"), fullPage: true });
    return;
  }
  await page.getByLabel("Unidade da compra").selectOption("g");
  await page.locator("#purchase-qty").fill("750");
  await page.locator("#purchase-cost").fill("4");
  await page.locator("#purchase-lot").fill("P6422-750-G");
  await expect(page.getByText(/Entrada no estoque: 0\.75 kg/)).toBeVisible();
  await page.screenshot({ path: info.outputPath("compra-depois.png"), fullPage: true });
  const registered = page.waitForResponse(response => response.url().endsWith("/api/purchases") && response.request().method() === "POST");
  await page.getByTestId("purchase-save").click();
  const response = await registered;
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({
    input_unit: "g", input_qty: 750, qty: 0.75, remaining_qty: 0.75, unit: "kg",
    total_cost: 30, unit_cost: 40, lot_number: "P6422-750-G",
  });
  await expect(page.getByText("Compra: 750 g")).toBeVisible();
});
