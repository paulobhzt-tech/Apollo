import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

test("captura doze módulos com banco fictício", async ({ page, baseURL }, info) => {
  test.setTimeout(180_000);
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  await page.setViewportSize({ width: 1672, height: 941 });
  await page.goto("/login");
  await signInFixture(page);
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  const geometry: { module: string; width: number; height: number; failedZoom: number[] }[] = [];
  const resolutions = [[800, 600], [1024, 768], [1280, 720], [1366, 768], [1440, 900], [1920, 1080], [2560, 1440]];
  const capture = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2)).toBe(true);
    await page.screenshot({ path: info.outputPath(name + ".png"), animations: "disabled" });
    const original = page.viewportSize()!;
    for (const [width, height] of resolutions) {
      await page.setViewportSize({ width, height });
      const failedZoom = await page.evaluate(async () => {
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        const root = document.documentElement;
        const zoom = root.style.getPropertyValue("--apollo-display-zoom");
        try {
          return Array.from({ length: 26 }, (_, i) => 50 + 5 * i).filter(level => {
            root.style.setProperty("--apollo-display-zoom", `${level}%`);
            return root.scrollWidth > innerWidth + 2;
          });
        } finally {
          root.style.setProperty("--apollo-display-zoom", zoom);
        }
      });
      geometry.push({ module: name, width, height, failedZoom });
    }
    await page.setViewportSize(original);
  };
  const go = async (path: string, name: string | RegExp) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { name }).first()).toBeVisible();
  };
  const headers = { Origin: new URL(baseURL!).origin };
  const read = async (path: string) => {
    const response = await page.request.get("/api" + path);
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
  };
  const post = async (path: string, data: object) => {
    const response = await page.request.post("/api" + path, { headers, data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
  };
  const tables = await read("/tables");
  const table = tables.find((t: { id: string }) => t.id === "p40table401");
  const orderId = table.order_id ?? (await post("/tables/p40table401/open", { people: 2 })).order_id;
  const existing = await read("/tables/p40table401/order");
  if (!existing?.items.length) await post("/tables/p40table401/items", {
    order_id: orderId, client_ref: crypto.randomUUID(), items: [{ product_id: "p40product", qty: 2 }],
  });

  await page.goto("/");
  await expect(page.getByTestId("dashboard-active-tables")).toContainText("Mesa 401");
  const sidebar = page.locator("#apollo-navigation-sidebar");
  if (!await sidebar.isVisible()) await page.getByTestId("navigation-sidebar-toggle").click();
  await capture("01-painel");
  await page.goto("/mesas");
  await expect(page.getByTestId("table-card-401")).toBeVisible();
  await capture("03-mesas");
  await page.getByTestId("table-card-401").click();
  await expect(page.getByTestId("table-product-search")).toBeVisible();
  await capture("02-atendimento");
  await page.getByRole("button", { name: "Mais opções", exact: true }).click();
  await page.getByRole("menuitem", { name: "Dividir por cliente ou itens" }).click();
  await page.getByRole("spinbutton", { name: "Quantidade de Espetinho P40" }).fill("1");
  await page.getByRole("button", { name: "Calcular divisão" }).click();
  await expect(page.getByRole("button", { name: "Receber itens selecionados" })).toBeVisible();
  await capture("06-divisao");

  if (!await read("/cash/current")) await post("/cash/open", { opening_amount: 100 });
  await page.goto("/pdv");
  await page.getByTestId("product-card-p40product").click();
  await expect(page.getByTestId("pdv-checkout-button")).toBeEnabled();
  await capture("05-balcao");
  await page.getByTestId("pdv-checkout-button").click();
  await expect(page.getByTestId("payment-dialog")).toBeVisible();
  await capture("04-pagamentos");
  await go("/caixa", "Controle de Caixa");
  await expect(page.getByTestId("cash-sales-count")).toBeVisible();
  await capture("07-caixa");
  await go("/estoque", "Estoque & Insumos");
  await capture("08-estoque");
  await go("/financeiro", "Financeiro & DRE");
  await expect(page.getByTestId("dre-statement")).toBeVisible();
  await capture("09-financeiro");
  await go("/cozinha", "Cozinha e Bar (KDS)");
  await expect(page.getByTestId("kds-column-novo")).toContainText("Espetinho P40");
  await capture("10-cozinha");
  await go("/config", "Configurações");
  await capture("12-configuracoes");
  await page.context().clearCookies();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await signInFixture(page, "p40garcom");
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  await page.goto("/comanda-mobile");
  await expect(page.getByTestId("table-card-402")).toBeVisible();
  await capture("11-garcom-mobile");
  await info.attach("geometria-12-modulos", {
    body: JSON.stringify({ combinations: geometry.length * 26, geometry }, null, 2),
    contentType: "application/json",
  });
  expect(geometry).toHaveLength(12 * 7);
  expect(geometry.filter(row => row.failedZoom.length)).toEqual([]);
});
