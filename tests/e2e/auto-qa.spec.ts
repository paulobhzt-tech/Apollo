import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { confirmFictitiousEnrollment, submitFictitiousPassword } from "./fictitious-mfa";

const source = readFileSync(path.resolve(__dirname, "../../frontend/src/App.tsx"), "utf8");
const routes = [...new Set([...source.matchAll(/<Route\s+path="(\/[^"]*)"/g)].map(m => m[1]))];
const dimensions = [[800,600],[1024,768],[1280,720],[1366,768],[1920,1080],
  [360,800],[390,844],[412,915],[768,1024],[1024,768]];

test("inventário de rotas, sessão com MFA e geometria do navegador", async ({ page }, info) => {
  const evidence: { route: string; status?: number; controls?: number; overflow?: string[] }[] = [];
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.name + ": " + error.message.slice(0, 120)));
  try {
    await page.goto("/login");
    await submitFictitiousPassword(page, "p40admin");
    await confirmFictitiousEnrollment(page);
    await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
    expect(routes.length).toBeGreaterThan(20);
    for (const route of routes) {
      if (route === "/login" || route.includes(":")) {
        evidence.push({ route });
        continue;
      }
      const response = await page.goto(route, { waitUntil: "domcontentloaded" });
      expect.soft(response?.status(), route).toBe(200);
      await expect.soft(page.locator("body"), route).toBeVisible();
      const overflow: string[] = [];
      for (const [width, height] of dimensions) {
        await page.setViewportSize({ width, height });
        const tooWide = await page.evaluate(() => new Promise<boolean>(resolve => {
          requestAnimationFrame(() => requestAnimationFrame(() => {
            resolve(document.documentElement.scrollWidth > innerWidth + 2);
          }));
        }));
        if (tooWide) overflow.push(`${width}x${height}`);
      }
      evidence.push({ route, status: response?.status(),
        controls: await page.locator("button, a[href], input, select, textarea, [role=tab]").count(), overflow });
      expect.soft(overflow, route).toEqual([]);
    }
    expect.soft(errors).toEqual([]);
  } finally {
    await info.attach("rotas-e-geometria", { body: JSON.stringify({ evidence, errors }),
      contentType: "application/json" });
  }
});

test("o 403 de configuração apresenta a orientação do proxy", async ({ page }) => {
  await page.route("**/__gestao/operacao-bloqueada.json", route => route.abort());
  await page.goto("/login");
  await submitFictitiousPassword(page, "p40garcom");
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  await page.goto("/mesas");
  await expect(page.getByTestId("table-card-401")).toBeVisible();
  await page.route("**/api/tables/p40table401/open", route => route.fulfill({
    status: 403,
    json: { detail: "Gestão está em modo de configuração. Use o laboratório privado.",
      code: "GESTAO_CONFIGURACAO" },
  }));
  await page.getByTestId("table-card-401").click();
  await page.getByTestId("open-table-button").click();
  await expect(page.getByText(/Gestão está em modo de configuração/)).toBeVisible();
});

test("modo de configuração desabilita atendimento e mantém o cadastro", async ({ page }) => {
  test.skip(process.env.APOLLO_QA_SETUP_UI !== "1", "Requer o build que inclui o modo de configuração.");
  await page.route("**/__gestao/operacao-bloqueada.json", route => route.fulfill({
    json: { code: "GESTAO_CONFIGURACAO", detail: "Gestão está em modo de configuração." },
  }));
  await page.route("**/api/tables/*/open", route => {
    throw new Error("O modo de configuração não deve enviar abertura de mesa: " + route.request().method());
  });
  await page.goto("/login");
  await submitFictitiousPassword(page, "p40caixa1");
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  await page.goto("/mesas");
  await expect(page.getByRole("status").filter({ hasText: "Gestão está em modo de configuração." })).toBeVisible();
  await expect(page.getByTestId("table-card-401")).toBeDisabled();
  await expect(page.getByTestId("new-table-open-button")).toBeEnabled();
});

test("mesa, balcão e estoque reconciliam com o fechamento fictício", async ({ page, baseURL }) => {
  await page.goto("/login");
  await submitFictitiousPassword(page, "p40caixa2");
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  const send = async (route: string, data: object) => {
    const response = await page.request.post("/api" + route, { data, headers: { Origin: baseURL! } });
    expect(response.status(), route).toBeGreaterThanOrEqual(200);
    expect(response.status(), route).toBeLessThan(300);
    return response.json();
  };
  const get = async (route: string) => {
    const response = await page.request.get("/api" + route);
    expect(response.ok(), route).toBe(true);
    return response.json();
  };
  const before = (await get("/ingredients")).find((i: { id: string }) => i.id === "p40ing").stock;
  const cash = await send("/cash/open", { opening_amount: 0 });
  const table = await send("/tables/p40table402/open", { people: 2 });
  const entry = { order_id: table.order_id, client_ref: randomUUID(),
    items: [{ product_id: "p40product", qty: 1 }] };
  await send("/tables/p40table402/items", entry);
  await send("/tables/p40table402/items", entry);
  const tickets = await get("/kds/tickets");
  expect(tickets.filter((t: { order_id: string }) => t.order_id === table.order_id)).toHaveLength(1);
  await send("/tables/p40table402/pay", { expected_order_id: table.order_id, emit_invoice: false,
    payments: [{ method: "dinheiro", amount: 4 }, { method: "credito", brand: "visa", amount: 6 }] });
  await send("/pdv/sale", { expected_session_id: cash.id, client_ref: randomUUID(),
    emit_invoice: false, send_to_kitchen: false, items: [{ product_id: "p40product", qty: 1 }],
    payments: [{ method: "dinheiro", amount: 10 }] });
  const close = await send("/cash/close", { expected_session_id: cash.id, counted_amount: 14 });
  expect(close).toMatchObject({ status: "fechado", difference: 0, sales_count: 2 });
  const after = (await get("/ingredients")).find((i: { id: string }) => i.id === "p40ing").stock;
  expect(before - after).toBe(2);
});
