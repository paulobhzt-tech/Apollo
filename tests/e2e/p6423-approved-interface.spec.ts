import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

test("persiste menu lateral e apresenta o atendimento real no painel", async ({ page, baseURL }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await signInFixture(page);
  const headers = { Origin: new URL(baseURL!).origin };
  const tables = await page.request.get("/api/tables");
  expect(tables.ok()).toBe(true);
  const fixture = (await tables.json()).find((table: { id: string }) => table.id === "p40table401");
  expect(fixture).toBeDefined();
  if (!fixture.order_id) {
    const opened = await page.request.post("/api/tables/p40table401/open", { headers, data: { people: 2 } });
    expect(opened.ok()).toBe(true);
  }
  await page.goto("/");
  await expect(page.getByTestId("dashboard-active-tables")).toContainText("Mesa 401");
  const toggle = page.getByTestId("navigation-sidebar-toggle");
  const sidebar = page.locator("#apollo-navigation-sidebar");
  await toggle.click();
  await expect(sidebar.getByRole("link", { name: "Mesas & Comandas" })).toBeVisible();
  await expect(page.getByTestId("top-menu-groups")).toBeHidden();
  await page.reload();
  await expect(sidebar).toBeVisible();
  await page.screenshot({ path: info.outputPath("painel-lateral.png"), animations: "disabled" });
  await sidebar.getByRole("link", { name: "Mesas & Comandas" }).click();
  await page.getByTestId("table-card-401").click();
  await page.getByTestId("table-product-search").fill("Espetinho");
  await page.getByTestId("table-product-search").press("Enter");
  await expect(page.getByTestId("table-draft-total")).toContainText("10,00");
  await expect(page.getByTestId("table-order-total")).toContainText("0,00");
  await page.screenshot({ path: info.outputPath("atendimento.png"), animations: "disabled" });
  await page.getByTestId("table-workspace-close").click();
  await toggle.click();
  await expect(sidebar).toBeHidden();
  await expect(page.getByTestId("top-menu-groups")).toBeVisible();
});

test("recebe R$ 100,00 por R$ 79,00 e grava R$ 21,00 de troco", async ({ page, baseURL }, info) => {
  await page.goto("/login");
  await signInFixture(page);
  const headers = { Origin: new URL(baseURL!).origin };
  const cash = await page.request.post("/api/cash/open", { headers, data: { opening_amount: 0 } });
  expect([200, 400, 409]).toContain(cash.status());
  await page.goto("/pdv");
  await page.getByTestId("product-card-p40product").click();
  const quantity = page.getByRole("textbox", { name: "Quantidade em un" });
  await quantity.fill("8");
  await quantity.press("Enter");
  await page.getByTestId("pdv-checkout-button").click();
  const pay = page.getByTestId("payment-dialog");
  await pay.getByRole("button", { name: "Consumo e ajustes" }).click();
  await pay.getByTestId("payment-discount-input").fill("100");
  await pay.getByLabel("Justificativa do desconto").fill("Conferência fictícia P64.23");
  await pay.getByTestId("payment-emit-invoice-checkbox").uncheck();
  await pay.getByRole("button", { name: "Pagamento", exact: true }).click();
  await pay.getByRole("button", { name: /^R\$\s*100,00$/ }).click();
  await pay.getByTestId("payment-add-button").click();
  await expect(pay.getByTestId("payment-total")).toContainText("79,00");
  await expect(pay.getByTestId("payment-change")).toContainText("21,00");
  await expect(pay.getByTestId("payment-remaining")).toContainText("0,00");
  await page.screenshot({ path: info.outputPath("recebimento-79-100.png"), animations: "disabled" });
  const response = page.waitForResponse(res => res.url().endsWith("/api/pdv/sale") && res.request().method() === "POST");
  await pay.getByTestId("payment-confirm-button").click();
  const result = await response;
  expect(result.ok()).toBe(true);
  expect((await result.json()).order).toMatchObject({ total: 79, change: 21, payments: [{ method: "dinheiro", amount: 100 }] });
});
