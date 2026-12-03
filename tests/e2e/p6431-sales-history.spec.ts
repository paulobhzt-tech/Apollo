import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

const base = process.env.APOLLO_E2E_BASE_URL || "https://127.0.0.1:8001";

test("filters sales and totals together and restores search with F3", async ({ page }, info) => {
  const comparison = process.env.APOLLO_P647_SIDE;
  await page.goto(base);
  await signInFixture(page, "p40caixa2");
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  const headers = { Origin: base };
  const current = await page.request.get(base + "/api/cash/current");
  expect(current.ok()).toBeTruthy();
  if (await current.json() === null) {
    const opened = await page.request.post(base + "/api/cash/open", { headers, data: { opening_amount: 0 } });
    expect(opened.ok()).toBeTruthy();
  }
  const sale = await page.request.post(base + "/api/pdv/sale", { headers, data: {
    client_ref: "p6431-history-" + randomUUID(),
    items: [{ product_id: "p40product", qty: 1 }],
    payments: [{ method: "dinheiro", amount: 10 }],
    emit_invoice: false,
  } });
  expect(sale.ok()).toBeTruthy();
  const { order } = await sale.json();
  await page.goto(base + "/vendas");
  const itemRow = page.getByTestId("history-item-" + order.items[0].id);
  await expect(itemRow).toBeVisible();
  if (!comparison) {
    const themeToggle = page.getByTestId("theme-toggle");
    if (await themeToggle.getAttribute("aria-label") === "Ativar modo claro") {
      await themeToggle.click();
    }
    await expect(page.locator("html")).toHaveClass(/\blight\b/);
    await expect(itemRow.getByText(order.items[0].name, { exact: true })).toHaveCSS("color", "rgb(17, 24, 39)");
  }
  if (process.env.APOLLO_P647_SIDE === "p6430") {
    await page.getByTestId("history-search-input").fill(String(order.number));
    await page.getByTestId("tab-history-sales").click();
    await expect(page.getByTestId("history-sale-" + order.number)).toBeVisible();
    await page.screenshot({ path: info.outputPath("historico-base-p6430.png") });
    return;
  }
  await page.getByText("Filtros de vendas", { exact: false }).click();
  const search = page.getByTestId("history-search-input");
  await expect(search).toBeHidden();
  await page.keyboard.press("F3");
  await expect(search).toBeFocused();
  await search.fill("#" + order.number);
  await expect(page.getByTestId("history-count")).toContainText("1");
  await expect(page.getByTestId("history-paid-total")).toContainText("10,00");
  await page.getByTestId("tab-history-sales").click();
  await expect(page.getByTestId("history-sale-" + order.number)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2)).toBe(true);
  await page.screenshot({ path: info.outputPath("historico-venda-filtrada.png") });
  await search.fill("produto fictício ausente " + randomUUID());
  await expect(page.getByTestId("history-count")).toContainText("0");
  await expect(page.getByTestId("history-paid-total")).toContainText("0,00");
});
