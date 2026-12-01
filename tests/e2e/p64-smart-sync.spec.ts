import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

test("registers, monitors and revokes an isolated Smart Sync terminal", async ({ page, browser, baseURL }, info) => {
  test.setTimeout(90000);
  const origin = new URL(baseURL!).origin;
  await page.goto("/login");
  await signInFixture(page);
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  await page.goto("/admin-mobile");
  await page.getByText("Central Apollo Smart Sync", { exact: true }).click();
  await expect(page.getByText(/cadastrados/)).toBeVisible();

  const terminalName = `Caixa Smart Sync fictício ${randomUUID().slice(0, 8)}`;
  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    const worker = await context.newPage();
    await worker.goto("/login");
    await signInFixture(worker, "p40caixa2");
    await worker.getByTestId("global-sync").click();
    const dialog = worker.getByRole("dialog", { name: "Sincronização deste dispositivo" });
    await dialog.getByLabel("Nome do dispositivo").fill(terminalName);
    await dialog.getByRole("button", { name: "Solicitar autorização do dispositivo" }).click();
    await expect(dialog.getByText(/Aguardando autorização/)).toBeVisible();
    expect((await worker.request.post("/api/cash/open", {
      headers: { Origin: origin }, data: { opening_amount: 0 },
    })).status()).toBe(403);

    const state = async () => (await worker.request.get("/api/smart-sync/device")).json();
    const { device } = await state();
    expect(device.status).toBe("pending");
    const row = page.getByRole("article").filter({ hasText: terminalName });
    await expect(row).toBeVisible({ timeout: 35000 });
    await row.getByRole("button", { name: "Autorizar", exact: true }).click();
    await expect(row.getByRole("heading")).toContainText("Autorizado");
    expect((await state()).device.status).toBe("authorized");
    const contact = (await worker.request.post("/api/smart-sync/heartbeat", {
      headers: { Origin: origin }, data: { pending: 1, review: 0 },
    })).json();
    expect((await contact).confirmed_at).toBeNull();
    await page.screenshot({ path: info.outputPath("smart-sync-central-mobile.png"), animations: "disabled" });

    page.once("dialog", prompt => prompt.accept());
    await row.getByRole("button", { name: "Revogar", exact: true }).click();
    await expect(row.getByRole("heading")).toContainText("Dispositivo bloqueado");
    expect((await worker.request.post("/api/cash/open", {
      headers: { Origin: origin }, data: { opening_amount: 0 },
    })).status()).toBe(403);
  } finally {
    await context.close();
  }
});

test("saves cash sale before dispatch and confirms the original receipt after a lost response", async ({ page, baseURL }) => {
  test.setTimeout(90000);
  const origin = new URL(baseURL!).origin;
  await page.goto("/login");
  await signInFixture(page, "p40caixa1");
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  const opened = await page.request.post("/api/cash/open", { headers: { Origin: origin }, data: { opening_amount: 20 } });
  expect(opened.ok()).toBe(true);
  await page.goto("/pdv");
  await page.getByTestId("product-card-p40product").click();
  await page.getByTestId("pdv-checkout-button").click();
  const payment = page.getByTestId("payment-dialog");
  await expect(payment).toBeVisible();
  const invoice = payment.getByTestId("payment-emit-invoice-checkbox");
  if (!await invoice.isVisible()) {
    await payment.getByRole("button", { name: "Consumo e ajustes", exact: true }).click();
    await invoice.uncheck();
    await payment.getByRole("button", { name: "Pagamento", exact: true }).click();
  } else {
    await invoice.uncheck();
  }
  await payment.getByRole("button", { name: /^R\$\s*10,00$/ }).click();
  await payment.getByTestId("payment-add-button").click();
  let attempts = 0;
  let reference = "";
  let recorded = false;
  let committed = false;
  const request = "**/api/pdv/sale";
  await page.route(request, async route => {
    attempts++;
    reference = route.request().postDataJSON().client_ref;
    recorded = await page.evaluate(clientRef => Object.keys(localStorage)
      .filter(key => key.startsWith("pdv_offline_queue")).some(key =>
        JSON.parse(localStorage.getItem(key) ?? "[]").some((entry: { payload: { client_ref: string } }) =>
          entry.payload.client_ref === clientRef)), reference);
    committed = (await route.fetch()).ok();
    await route.abort("connectionreset");
  });
  await payment.getByTestId("payment-confirm-button").click();
  await expect(payment).toBeHidden();
  expect(recorded).toBe(true);
  expect(committed).toBe(true);

  await page.getByTestId("global-sync").click();
  const panel = page.getByRole("dialog", { name: "Sincronização deste dispositivo" });
  await expect(panel.getByTestId("global-sync-state")).toHaveText("Pendências");
  const verified = page.waitForResponse(response => response.url().endsWith("/api/smart-sync/receipts/sale"));
  await panel.getByRole("button", { name: "Sincronizar agora" }).click();
  const response = await verified;
  expect(await response.json()).toMatchObject({ state: "confirmed", reference });
  await expect(panel.getByTestId("global-sync-state")).toHaveText("Sincronizado");
  expect(attempts).toBe(1);
});
