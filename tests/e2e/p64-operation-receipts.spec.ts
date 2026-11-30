import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

test("recovers a committed cash movement after response loss and a browser reload", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const headers = { Origin: origin };
  await page.goto("/login");
  await signInFixture(page, "p40caixa2");
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  const current = await page.request.get("/api/cash/current");
  expect(current.ok()).toBe(true);
  let cash = await current.json();
  const originalCount = cash?.movements.length ?? 0;
  if (!cash) {
    const opened = await page.request.post("/api/cash/open", { headers, data: { opening_amount: 0 } });
    expect(opened.ok()).toBe(true);
    cash = await opened.json();
  }
  await page.goto("/caixa");

  async function fillMovement() {
    await page.getByTestId("cash-move-type-suprimento").click();
    await page.getByTestId("cash-move-amount-input").fill("250");
    await page.getByTestId("cash-move-note-input").fill("Recibo fictício P64.13");
  }
  await fillMovement();
  const routePattern = "**/api/cash/movement";
  let reference = "";
  let committed = false;
  await page.route(routePattern, async route => {
    reference = route.request().headers()["idempotency-key"];
    committed = (await route.fetch()).ok();
    await route.abort("connectionreset");
  });
  await page.getByTestId("cash-move-button").click();
  await expect(page.getByText("Resultado incerto.", { exact: false }).first()).toBeVisible();
  expect(committed).toBe(true);
  expect(reference).toMatch(/^[a-z0-9-]{36}$/);

  await page.unroute(routePattern);
  await page.reload();
  await fillMovement();
  const lookup = page.waitForResponse(response => response.url().endsWith("/api/smart-sync/operations/lookup"));
  await page.getByTestId("cash-move-button").click();
  expect(await (await lookup).json()).toMatchObject({ state: "confirmed", reference });
  await expect(page.getByTestId("cash-move-note-input")).toHaveValue("");
  const reconciled = await (await page.request.get("/api/cash/current")).json();
  expect(reconciled.id).toBe(cash.id);
  expect(reconciled.movements).toHaveLength(originalCount + 1);
  if (originalCount === 0) {
    const closed = await page.request.post("/api/cash/close", { headers,
      data: { counted_amount: reconciled.expected_cash, expected_session_id: reconciled.id },
    });
    expect(closed.ok()).toBe(true);
    expect((await closed.json()).difference).toBe(0);
  }
});
