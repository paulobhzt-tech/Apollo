import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

const routes = [
  ["/mesas", "table-card-401"],
  ["/pdv", "pdv-checkout-button"],
  ["/caixa", "cash-open-button"],
  ["/produtos", "products-search"],
  ["/estoque", "tab-insumos"],
  ["/financeiro", "dre-gross"],
  ["/config", "config-tab-printers"],
  ["/cozinha", "kds-summary"],
] as const;
const screens = [[390, 844], [800, 600], [1024, 768], [1366, 768]] as const;
const levels = ["50", "90", "100", "175"];

test("mantém a largura e as ações acessíveis em oito módulos", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/login");
  await signInFixture(page);
  for (const [route, action] of routes) {
    await page.goto(route);
    const control = page.getByTestId(action);
    await expect(control).toBeVisible();
    await page.getByTestId("display-controls-trigger").click();
    const zoom = page.getByLabel("Zoom da interface", { exact: true });
    for (const [width, height] of screens) {
      await page.setViewportSize({ width, height });
      for (const level of levels) {
        await zoom.selectOption(level);
        await expect.poll(() => page.evaluate(() =>
          document.documentElement.style.getPropertyValue("--apollo-display-zoom"),
        )).toBe(`${level}%`);
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2),
          { message: `${route} · ${width} × ${height} · ${level}%` },
        ).toBe(true);
        await control.scrollIntoViewIfNeeded();
        await expect(control).toBeInViewport({ ratio: 0.98 });
      }
      // Scrolling the action can move the zoom picker above the viewport.
      await zoom.scrollIntoViewIfNeeded();
    }
  }
});
