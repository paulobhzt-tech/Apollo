import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

const resolutions = [[800, 600], [1024, 768], [1280, 720], [1366, 768], [1440, 900], [1920, 1080], [2560, 1440]];
const zoomLevels = Array.from({ length: 26 }, (_, index) => 50 + 5 * index);

test("mantém ações essenciais de mesa e pagamento nos 182 pares de resolução e zoom", async ({ page, baseURL }, info) => {
  test.setTimeout(180_000);
  await page.goto("/login");
  await signInFixture(page);

  const geometry = async (flow: string, controls: string[]) => {
    const failures: string[] = [];
    for (const [width, height] of resolutions) {
      await page.setViewportSize({ width, height });
      const measure = () => page.evaluate(async ({ levels, testIds }) => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const root = document.documentElement;
        const original = root.style.getPropertyValue("--apollo-display-zoom");
        try {
          return levels.flatMap(level => {
            root.style.setProperty("--apollo-display-zoom", `${level}%`);
            const clipped = testIds.filter(id => {
              const target = document.querySelector(`[data-testid="${id}"]`);
              if (!target) return true;
              const { left, top, right, bottom, width, height } = target.getBoundingClientRect();
              return width === 0 || height === 0 || left < -1 || top < -1 || right > innerWidth + 1 || bottom > innerHeight + 1;
            });
            if (root.scrollWidth > innerWidth + 2) clipped.push("largura global");
            return clipped.length ? [`${level}% ${clipped.join(", ")}`] : [];
          });
        } finally {
          root.style.setProperty("--apollo-display-zoom", original);
        }
      }, { levels: zoomLevels, testIds: controls });
      let issues = await measure();
      const deadline = Date.now() + 4_000;
      while (issues.length && Date.now() < deadline) {
        await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 150)));
        issues = await measure();
      }
      failures.push(...issues.map(issue => `${flow} ${width}×${height} ${issue}`));
    }
    return failures;
  };

  const headers = { Origin: new URL(baseURL!).origin };
  const table = await page.request.post("/api/tables", { headers, data: { kind: "mesa", number: 88262 } });
  expect(table.ok(), await table.text()).toBe(true);
  await page.goto("/mesas?numero=88262");
  await page.getByTestId("table-card-88262").click();
  await page.getByTestId("open-table-button").click();
  await expect(page.getByTestId("table-order-total")).toBeVisible();
  await page.getByTestId("product-card-p40product").click();
  await expect(page.getByTestId("table-draft-total")).toContainText("10,00");
  await expect(page.getByTestId("table-service-total")).toContainText("10,00");
  const tableFailures = await geometry("Mesas", [
    "table-workspace-footer", "table-order-total", "table-draft-total", "table-service-total",
    "request-bill-button", "send-to-kitchen-button", "close-table-button", "table-workspace-close",
  ]);
  await page.setViewportSize({ width: 800, height: 600 });
  await page.evaluate(() => document.documentElement.style.setProperty("--apollo-display-zoom", "175%"));
  await expect(page.getByTestId("table-workspace-footer")).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath("atendimento-800x600-175.png"), animations: "disabled" });
  await page.evaluate(() => document.documentElement.style.removeProperty("--apollo-display-zoom"));

  const opening = await page.request.post("/api/cash/open", {
    data: { opening_amount: 0 }, headers,
  });
  expect([200, 400, 409]).toContain(opening.status());
  await page.goto("/pdv");
  await page.getByTestId("product-card-p40product").click();
  await page.getByTestId("pdv-checkout-button").click();
  await expect(page.getByTestId("payment-confirm-button")).toBeVisible();
  const paymentFailures = await geometry("Recebimento", ["payment-total", "payment-confirm-button"]);
  await info.attach("matriz-critica", {
    body: JSON.stringify({ combinationsPerFlow: resolutions.length * zoomLevels.length, tableFailures, paymentFailures }, null, 2),
    contentType: "application/json",
  });
  expect([...tableFailures, ...paymentFailures]).toEqual([]);
});
