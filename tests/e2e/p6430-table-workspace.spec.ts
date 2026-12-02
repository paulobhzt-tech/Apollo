import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

const base = process.env.APOLLO_E2E_BASE_URL || "https://127.0.0.1:8001";

test("folds the table header while keeping the order draft and actions accessible", async ({ page }, info) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(base);
  await signInFixture(page, "p40caixa1");
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  await page.goto(base + "/mesas");
  await page.getByTestId("table-card-401").click();
  const open = page.getByTestId("open-table-button");
  if (await open.isVisible()) await open.click();
  const workspace = page.getByTestId("table-sheet");
  await expect(workspace.getByTestId("table-product-search")).toBeEnabled();
  await page.keyboard.press("F3");
  await expect(workspace.getByTestId("table-product-search")).toBeFocused();
  await workspace.getByTestId("product-card-p40product").click();
  const draft = workspace.getByTestId("table-draft-total");
  await expect(draft).toHaveText(/10,00/);
  await page.screenshot({ path: info.outputPath("mesa-cabecalho-completo.png") });

  await workspace.getByRole("button", { name: "Recolher cabeçalho" }).click();
  await expect(workspace.locator("#table-workspace-context")).toBeHidden();
  await expect(workspace.getByTestId("close-table-button")).toBeInViewport();
  await expect(workspace.getByTestId("send-to-kitchen-button")).toBeInViewport();
  await expect(draft).toHaveText(/10,00/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2)).toBe(true);
  await page.screenshot({ path: info.outputPath("mesa-cabecalho-recolhido.png") });

  await workspace.getByTestId("table-workspace-close").click();
  await page.getByTestId("table-card-401").click();
  await expect(workspace.getByRole("button", { name: "Expandir cabeçalho" })).toBeVisible();
  await expect(draft).toHaveText(/10,00/);
  await workspace.getByRole("button", { name: "Expandir cabeçalho" }).click();
  await expect(workspace.locator("#table-workspace-context")).toBeVisible();
});
