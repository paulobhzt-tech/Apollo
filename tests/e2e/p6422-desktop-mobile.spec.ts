import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

test("preserva catálogo, rascunho e ações nas cinco larguras de atendimento", async ({ page }, info) => {
  const baseline = process.env.APOLLO_VISUAL_BASELINE === "1";
  await page.goto("/login");
  await signInFixture(page);
  await page.goto("/mesas");
  await page.getByTestId("table-card-401").click();
  const open = page.getByTestId("open-table-button");
  if (await open.isVisible()) await open.click();
  const search = page.getByTestId("table-product-search");
  await expect(search).toBeVisible();
  await search.fill("Espetinho");
  await search.press("Enter");
  const send = page.getByTestId("send-to-kitchen-button");
  await expect(send).toBeEnabled();
  const capture = (name: string) => page.screenshot({ path: info.outputPath(name + ".png"), animations: "disabled" });

  for (const [themeIndex, theme] of ["dark", "light"].entries()) {
    if (themeIndex) {
      await page.getByTestId("table-workspace-close").click();
      await page.getByTestId("theme-toggle").click();
      await page.getByTestId("table-card-401").click();
      await expect(send).toBeEnabled();
    }
    await page.setViewportSize({ width: 1366, height: 768 });
    await expect(page.getByRole("region", { name: "Itens do pedido" })).toBeVisible();
    await capture("atendimento-1366-" + theme);
    for (const width of [320, 360, 390, 414, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(send).toBeInViewport({ ratio: 1 });
      if (!baseline) {
        const catalog = page.getByRole("button", { name: "Catálogo", exact: true });
        const order = page.getByRole("button", { name: /^Comanda \(/ });
        await order.click();
        await expect(page.getByTestId("pending-line-0")).toBeVisible();
        await expect(search).toBeHidden();
        await page.keyboard.press("F3");
        await expect(search).toBeFocused();
        await expect(catalog).toHaveAttribute("aria-pressed", "true");
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2)).toBe(true);
      if (width === 390) {
        await capture("atendimento-390-" + theme);
        await send.click();
        await expect(page.getByRole("heading", { name: /Revisar/ })).toBeVisible();
        await capture("revisao-390-" + theme);
        await page.keyboard.press("Escape");
      }
    }
  }
});

test("garçom envia uma comanda pelo celular sem acesso a custos", async ({ page }) => {
  test.skip(process.env.APOLLO_VISUAL_BASELINE === "1", "Cenário da candidata");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await signInFixture(page, "p40garcom");
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  await page.goto("/comanda-mobile");
  await page.getByTestId("table-card-402").click();
  const open = page.getByTestId("open-table-button");
  if (await open.isVisible()) await open.click();
  const total = page.getByTestId("table-order-total");
  const initialTotal = await total.textContent();
  const search = page.getByTestId("table-product-search");
  await search.fill("Espetinho");
  const product = page.getByTestId("product-card-p40product");
  await expect(product).not.toContainText(/custo|margem/i);
  await product.click();
  const order = page.getByRole("button", { name: /^Comanda \(/ });
  await order.click();
  await expect(page.getByTestId("pending-line-0")).toContainText("Espetinho P40");
  await page.getByTestId("send-to-kitchen-button").click();
  await page.getByTestId("waiter-confirm-send").click();
  await expect(page.getByTestId("pending-line-0")).toHaveCount(0);
  await expect(total).not.toHaveText(initialTotal!);
  await expect(page.getByTestId("request-bill-button")).toBeEnabled();
  await expect(page.getByTestId("close-table-button")).toHaveCount(0);
  await page.goto("/estoque");
  await expect(page.getByRole("heading", { name: "Acesso restrito" })).toBeVisible();
  expect((await page.request.get("/api/ingredients")).status()).toBe(403);
});
