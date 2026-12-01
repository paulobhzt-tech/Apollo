import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

test("mantém o cabeçalho compacto e os atalhos legíveis em todos os níveis de zoom", async ({ page }, info) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Entrar com PIN", exact: true }).click();
  const pin = page.getByTestId("pin-panel");
  await expect(page.getByTestId("pin-submit")).toBeVisible();
  await pin.screenshot({ path: info.outputPath("pin.png"), animations: "disabled" });
  if (!process.env.APOLLO_P6423_BASELINE) {
    expect(await pin.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  }
  await page.getByRole("button", { name: "Entrar com usuário e senha", exact: true }).click();
  await signInFixture(page);
  await page.goto("/");
  const ribbon = page.getByTestId("apollo-ribbon");
  const controls = page.getByTestId("display-controls-trigger");
  await controls.click();
  const zoom = page.getByLabel("Zoom da interface", { exact: true });
  const levels = Array.from({ length: 26 }, (_, index) => 50 + index * 5);
  for (const level of levels) {
    await zoom.selectOption(String(level));
    await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("--apollo-display-zoom"))).toBe(`${level}%`);
    if (!process.env.APOLLO_P6423_BASELINE) {
      await expect.poll(() => ribbon.evaluate(header => {
        const tray = header.querySelector("[data-testid=shortcut-tray]")!;
        const bounds = tray.getBoundingClientRect();
        const font = parseFloat(getComputedStyle(document.documentElement).fontSize);
        const compact = header.getBoundingClientRect().height <= font * 8;
        const links = [...tray.querySelectorAll("a:not([aria-hidden=true])")];
        const linksFit = links.length > 0 && links.every(link => {
          const label = link.querySelector("span")!;
          const range = document.createRange();
          range.selectNodeContents(label);
          const rect = link.getBoundingClientRect();
          return range.getClientRects().length === 1 && rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1;
        });
        return { compact, linksFit, noPageOverflow: document.documentElement.scrollWidth <= innerWidth + 2 };
      }), { message: `Geometria em ${level}%` }).toEqual({ compact: true, linksFit: true, noPageOverflow: true });
    }
    if ([90, 175].includes(level)) {
      await controls.click();
      await page.screenshot({ path: info.outputPath(`painel-${level}.png`), animations: "disabled" });
      await controls.click();
    }
  }
  await zoom.selectOption("175");
  await controls.click();
  const more = page.getByRole("button", { name: "Mais atalhos" });
  await expect(more).toBeVisible();
  await more.click();
  const menu = page.getByRole("dialog", { name: "Atalhos da seção" });
  await expect(menu.getByRole("link").first()).toBeVisible();
  await menu.getByRole("link").first().click();
  await expect(menu).toBeHidden();
  await page.goto("/funcionarios");
  await page.getByTestId("new-employee-button").click();
  if (!process.env.APOLLO_P6423_BASELINE) await expect(page.getByTestId("employee-save-button")).toBeInViewport();
  await page.getByTestId("employee-dialog").screenshot({ path: info.outputPath("cadastro.png"), animations: "disabled" });
});
