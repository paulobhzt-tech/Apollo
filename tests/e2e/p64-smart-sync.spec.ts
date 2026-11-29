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

  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    const worker = await context.newPage();
    await worker.goto("/login");
    await signInFixture(worker, "p40caixa2");
    await worker.getByTestId("global-sync").click();
    const dialog = worker.getByRole("dialog", { name: "Sincronização deste dispositivo" });
    await dialog.getByLabel("Nome do dispositivo").fill("Caixa Smart Sync fictício");
    await dialog.getByRole("button", { name: "Solicitar autorização do dispositivo" }).click();
    await expect(dialog.getByText(/Aguardando autorização/)).toBeVisible();
    expect((await worker.request.post("/api/cash/open", {
      headers: { Origin: origin }, data: { opening_amount: 0 },
    })).status()).toBe(403);

    const state = async () => (await worker.request.get("/api/smart-sync/device")).json();
    const { device } = await state();
    expect(device.status).toBe("pending");
    const row = page.getByRole("article").filter({ hasText: "Caixa Smart Sync fictício" });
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
