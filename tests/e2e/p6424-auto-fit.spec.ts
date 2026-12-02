import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

const sizes = [[800, 600], [1024, 768], [1280, 720], [1366, 768], [1440, 900], [1920, 1080], [2560, 1440], [3840, 2160]];
const levels = Array.from({ length: 26 }, (_, i) => 50 + i * 5);

test("usa Auto Fit por padrão e limita a rolagem à área de trabalho", async ({ page }, info) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto("/login");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-apollo-viewport", "work-pane");
  await expect(root).toHaveAttribute("data-apollo-density", "compact");
  await page.getByTestId("pin-panel").getByText("Visualização", { exact: true }).click();
  await expect(page.getByLabel("Zoom da interface")).toHaveValue("auto");
  await signInFixture(page);
  await page.goto("/");
  const toolbar = page.getByTestId("apollo-ribbon");
  const toggle = page.getByTestId("display-controls-trigger");
  const zoom = page.getByLabel("Zoom da interface", { exact: true });
  await expect(toolbar).toBeVisible();
  const viewportFits = () => page.evaluate(() => {
    const doc = document.documentElement;
    const content = document.querySelector<HTMLElement>("main.apollo-workspace");
    return {
      outerWidth: doc.scrollWidth <= innerWidth + 2,
      outerHeight: doc.scrollHeight <= innerHeight + 2,
      usable: !!content && content.clientHeight >= 80 && getComputedStyle(content).overflowY === "auto",
    };
  });
  const expected = { outerWidth: true, outerHeight: true, usable: true };
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await expect.poll(viewportFits, { message: `Auto Fit ${width}×${height}` }).toEqual(expected);
    await toggle.click();
    await expect(zoom).toHaveValue("auto");
    for (const level of levels) {
      await zoom.selectOption(String(level));
      await expect.poll(() => root.evaluate(el => el.style.getPropertyValue("--apollo-display-zoom"))).toBe(`${level}%`);
      await expect.poll(viewportFits, { message: `${width}×${height} a ${level}%` }).toEqual(expected);
    }
    await page.getByRole("button", { name: "Restaurar configuração padrão" }).click();
    await expect(zoom).toHaveValue("auto");
    await toggle.click();
    if (width === 800 || width === 1366) {
      await page.screenshot({ path: info.outputPath(`auto-fit-${width}.png`), animations: "disabled" });
    }
  }

  await page.setViewportSize({ width: 800, height: 600 });
  for (const path of ["/caixa", "/mesas", "/pdv", "/produtos", "/estoque", "/financeiro", "/funcionarios", "/config"]) {
    await page.goto(path);
    await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
    await expect.poll(viewportFits, { message: path }).toEqual(expected);
  }
  await page.goto("/");
  await page.getByTestId("theme-toggle").click();
  await expect(root).toHaveClass(/\blight\b/);
  await expect.poll(viewportFits).toEqual(expected);
  await page.screenshot({ path: info.outputPath("auto-fit-claro.png"), animations: "disabled" });
  await toggle.click();
  await page.getByRole("button", { name: "Recolher atalhos automaticamente" }).click();
  await zoom.selectOption("90");
  await page.reload();
  await toggle.click();
  await expect(zoom).toHaveValue("90");
  await expect(page.getByRole("button", { name: "Recolher atalhos automaticamente" })).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Restaurar configuração padrão" }).click();
  await expect(zoom).toHaveValue("auto");
  const fullscreen = page.getByRole("button", { name: "Tela cheia", exact: true });
  if (await fullscreen.isVisible()) {
    await fullscreen.click();
    await expect(root).toHaveAttribute("data-apollo-window", "fullscreen");
    await page.getByRole("button", { name: "Sair da tela cheia" }).click();
    await expect(root).not.toHaveAttribute("data-apollo-window", "fullscreen");
  }
});
