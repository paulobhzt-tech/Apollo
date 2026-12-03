import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

const base = process.env.APOLLO_E2E_BASE_URL || "https://127.0.0.1:8001";
const workspaces = [
  ["/caixa", "Controle de Caixa"],
  ["/estoque", "Estoque & Insumos"],
  ["/vendas", "Histórico de Vendas"],
  ["/cozinha", "Cozinha e Bar (KDS)"],
] as const;

test("keeps navigation recoverable in the four operational workspaces", async ({ page }, info) => {
  await page.goto(base);
  await signInFixture(page, "p40caixa1");
  const ribbon = page.getByTestId("apollo-ribbon");
  await expect(ribbon).toBeVisible();
  const baseline = process.env.APOLLO_P647_SIDE === "p6431";

  for (const [route, title] of workspaces) {
    await page.goto(base + route);
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    const slug = route.slice(1);
    if (baseline) {
      await page.screenshot({ path: info.outputPath(`${slug}-base.png`) });
      continue;
    }
    const toggle = page.getByTestId("workspace-focus-toggle");
    await expect(ribbon).toBeVisible();
    await toggle.click();
    await expect(ribbon).toBeHidden();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Tela", exact: true })).toBeVisible();
    await page.reload();
    await expect(ribbon).toBeHidden();
    await expect(toggle).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2)).toBe(true);
    await page.screenshot({ path: info.outputPath(`${slug}-ampliado.png`) });
    await toggle.click();
    await expect(ribbon).toBeVisible();
  }
});
