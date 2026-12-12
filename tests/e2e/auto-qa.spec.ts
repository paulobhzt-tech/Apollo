import { expect, test } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { confirmFictitiousEnrollment, resetFictitiousAdmin, signInFixture, submitFictitiousPassword } from "./fictitious-mfa";

const source = readFileSync(path.resolve(__dirname, "../../frontend/src/App.tsx"), "utf8");
const routes = [...new Set([...source.matchAll(/<Route\s+path="(\/[^"]*)"/g)].map(m => m[1]))];
const dimensions = [[800,600],[1024,768],[1280,720],[1366,768],[1920,1080],
  [360,800],[390,844],[412,915],[820,1180],[1180,820]];

test("inventário de rotas, sessão com MFA e geometria do navegador", async ({ page }, info) => {
  const evidence: { route: string; status?: number; controls?: number; overflow?: string[]; elapsedMs?: number }[] = [];
  const catalog: { route: string; controls: Awaited<ReturnType<typeof inventory>> }[] = [];
  const inventory = () => page.locator(
    "button, a[href], input, select, textarea, form, details, summary, dialog, [role=button], [role=tab], [role=menuitem], [role=dialog], [role=combobox], [contenteditable], [aria-keyshortcuts]",
  ).evaluateAll(elements => elements.map(element => ({
    tag: element.tagName.toLowerCase(),
    role: element.getAttribute("role"),
    testId: element.getAttribute("data-testid"),
    type: element.getAttribute("type"),
    name: element.getAttribute("aria-label") || element.getAttribute("placeholder") ||
      (element instanceof HTMLButtonElement ? element.textContent?.trim().slice(0, 100) : null),
    shortcut: element.getAttribute("aria-keyshortcuts"),
    disabled: element.matches(":disabled, [aria-disabled=true]"),
    rendered: element.getClientRects().length > 0,
  })));
  const apiFailures: { screen: string; path: string; method: string; status: number }[] = [];
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.pathname.startsWith("/api/") && response.status() >= 400) {
      apiFailures.push({ screen: new URL(page.url()).pathname, path: url.pathname,
        method: response.request().method(), status: response.status() });
    }
  });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.name + ": " + error.message.slice(0, 120)));
  try {
    await page.goto("/login");
    await expect(page.locator('input[type="password"]').first()).toBeVisible();
    for (const [width,height] of dimensions) {
      await page.setViewportSize({width,height});
      await expect.soft.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), {message: `login ${width}x${height}`}).toBeLessThanOrEqual(2);
    }
    catalog.push({ route: "/login", controls: await inventory() });
    resetFictitiousAdmin();
    await submitFictitiousPassword(page, "p40admin");
    await confirmFictitiousEnrollment(page);
    await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
    expect(routes.length).toBeGreaterThan(20);
    for (const route of routes) {
      if (route === "/login") {
        evidence.push({ route });
        continue;
      }
      const resolved = route === "/cardapio/:tableId" ? "/cardapio/p40table401" : route;
      expect(resolved, "A rota parametrizada precisa de uma fixture").not.toContain(":");
      const start = performance.now();
      const response = await page.goto(resolved, { waitUntil: "domcontentloaded" });
      const elapsedMs = Math.round(performance.now() - start);
      await expect.soft(page, route).toHaveURL(url => url.pathname === resolved);
      if (resolved !== route) {
        await expect(page.getByTestId("public-table-label")).toContainText("Mesa 401");
        await page.getByTestId("public-track-preparation").click();
        await expect(page.getByTestId("public-preparation-status")).toContainText("Nenhum pedido em preparo");
      }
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
      catalog.push({ route, controls: await inventory() });
      evidence.push({ route, status: response?.status(), elapsedMs,
        controls: await page.locator("button, a[href], input, select, textarea, [role=tab]").count(), overflow });
      expect.soft(overflow, route).toEqual([]);
    }
    expect.soft(apiFailures.filter(item => item.status >= 500)).toEqual([]);
    expect.soft(catalog.map(item => item.route).sort()).toEqual([...routes].sort());
    expect.soft(errors).toEqual([]);
  } finally {
    const report = { routesDeclared: routes, catalog,
      totalControls: catalog.reduce((total, screen) => total + screen.controls.length, 0),
      scope: "Controles presentes no DOM após a navegação. A interação é comprovada pelos cenários Playwright, não pela presença no inventário.",
    };
    writeFileSync(path.join(process.env.APOLLO_QA_OUTPUT!, "controles.json"), JSON.stringify(report, null, 2) + "\n");
    await info.attach("rotas-e-geometria", { body: JSON.stringify({ evidence, errors, apiFailures }),
      contentType: "application/json" });
  }
});

const setupMessage = "Gestão está em modo de configuração. Use o laboratório privado.";

const managementTest = test.extend<{ management: { url: string; openings: () => number } }>({
  management: async ({ baseURL }, use, info) => {
    const publishNotice = info.tags.includes("@aviso-gestao");
    let openings = 0;
    const app = new URL(baseURL!);
    const server = createServer((incoming, outgoing) => {
      const pathname = new URL(incoming.url ?? "/", app).pathname;
      const notice = pathname === "/__gestao/operacao-bloqueada.json";
      const opening = incoming.method === "POST" && /^\/api\/tables\/[^/]+\/open$/.test(pathname);
      if (opening) openings++;
      if (opening || notice) {
        const status = opening ? 403 : publishNotice ? 200 : 404;
        outgoing.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        outgoing.end(JSON.stringify(status === 404 ? { detail: "Not Found" }
          : { code: "GESTAO_CONFIGURACAO", detail: setupMessage }));
        return;
      }
      // Use the browser-facing Host/Origin so the real app checks the same origin.
      const upstream = request(app, {
        path: incoming.url, method: incoming.method, headers: incoming.headers,
      }, response => {
        outgoing.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(outgoing);
      });
      upstream.on("error", () => outgoing.destroy());
      incoming.pipe(upstream);
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    try {
      await use({ url: "http://127.0.0.1:" + (server.address() as AddressInfo).port, openings: () => openings });
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  },
});

managementTest("o 403 de configuração apresenta a orientação do proxy", async ({ page, management }) => {
  await page.goto(management.url + "/login");
  await submitFictitiousPassword(page, "p40garcom");
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  await page.goto(management.url + "/mesas");
  await page.getByTestId("table-card-401").click();
  const blocked = page.waitForResponse(response =>
    response.url().endsWith("/api/tables/p40table401/open") && response.request().method() === "POST");
  await page.getByTestId("open-table-button").click();
  expect((await blocked).status()).toBe(403);
  await expect(page.getByText(setupMessage, { exact: true })).toBeVisible();
  expect(management.openings()).toBe(1);
  await test.info().attach("gestao-403", {
    body: JSON.stringify({ route: "/api/tables/p40table401/open", status: 403, attempts: 1 }),
    contentType: "application/json",
  });
});

managementTest("modo de configuração desabilita atendimento e mantém o cadastro",
  { tag: "@aviso-gestao" }, async ({ page, management }) => {
    await page.goto(management.url + "/login");
    await submitFictitiousPassword(page, "p40caixa1");
    await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
    await page.goto(management.url + "/mesas");
    await expect(page.getByRole("status").filter({ hasText: setupMessage })).toBeVisible();
    const table = page.getByTestId("table-card-401");
    await expect(table).toBeDisabled();
    await expect(page.getByTestId("new-table-open-button")).toBeEnabled();
    await expect(page.getByTestId("open-table-button")).toHaveCount(0);
    expect(management.openings()).toBe(0);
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
  await page.goto("/mesas");
  await page.getByTestId("table-card-402").click();
  const opening = page.waitForResponse(response =>
    response.url().endsWith("/api/tables/p40table402/open") && response.request().method() === "POST");
  await page.getByTestId("open-table-button").click();
  const opened = await opening;
  expect(opened.ok()).toBe(true);
  const table = await opened.json();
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
  await test.info().attach("reconciliacao", {
    body: JSON.stringify({ sales: close.sales_count, difference: close.difference, stockDebits: before - after,
      orderTickets: 1, tableOpeningStatus: opened.status() }),
    contentType: "application/json",
  });
});


test("cadastra, edita, cancela e confirma a exclusão de uma mesa fictícia", async ({ page }) => {
  await page.goto("/login");
  await signInFixture(page);
  await page.goto("/mesas");
  await page.getByTestId("new-table-open-button").click();
  const create = page.getByTestId("new-table-dialog");
  await create.getByLabel("Número inicial").fill("88381");
  await create.getByLabel("Quantidade").fill("1");
  await create.getByLabel("Nome (opcional)").fill("Mesa fictícia QA");
  await create.getByLabel("Lugares").fill("6");
  await create.getByTestId("new-table-save").click();
  await expect(create).toBeHidden();
  const card = page.getByTestId("table-card-88381");
  await expect(card).toContainText("Mesa fictícia QA");
  await card.click();
  const editor = page.getByTestId("table-sheet");
  await editor.getByLabel("Nome da mesa ou salão").fill("Mesa fictícia revisada");
  await editor.getByTestId("table-rename-save").click();
  const remove = editor.getByRole("button", { name: /Excluir Mesa 88381.*revisada/ });
  await expect(remove).toBeVisible();
  page.once("dialog", dialog => dialog.dismiss());
  await remove.click();
  await expect(editor).toBeVisible();
  page.once("dialog", dialog => dialog.accept());
  await remove.click();
  await expect(card).toHaveCount(0);
});


test.describe("toque e orientação", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("mantém a mesa pesquisada após girar a tela do garçom", async ({ page }) => {
    await page.goto("/login");
    await submitFictitiousPassword(page, "p40garcom");
    await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
    await page.goto("/comanda-mobile");
    const search = page.getByTestId("mobile-table-search");
    await page.getByTestId("waiter-tab-mesa").tap();
    await search.fill("401");
    await expect(page.getByTestId("table-card-401")).toBeVisible();
    await expect(page.getByTestId("table-card-402")).toHaveCount(0);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(search).toHaveValue("401");
    await page.getByTestId("table-card-401").tap();
    await expect(page.getByTestId("open-table-button")).toBeVisible();
  });
});


test("concilia desconto percentual e as três bandeiras no crédito e no débito", async ({ page, baseURL }, info) => {
  await page.goto("/login");
  await submitFictitiousPassword(page, "p40caixa2");
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  const headers = { Origin: baseURL! };
  const opening = await page.request.post("/api/cash/open", { headers, data: { opening_amount: 0 } });
  expect(opening.ok()).toBe(true);
  const shift = await opening.json();
  await page.goto("/pdv");

  const brands = ["visa", "mastercard", "elo"] as const;
  const methods = ["credito", "debito"] as const;
  const orderIds = new Set<string>();
  for (const method of methods) {
    for (const brand of brands) {
      const mixed = method === "credito" && brand === "visa";
      await page.getByTestId("product-card-p40product").click();
      await page.getByTestId("pdv-checkout-button").click();
      const dialog = page.getByTestId("payment-dialog");
      const confirm = dialog.getByTestId("payment-confirm-button");
      const add = dialog.getByTestId("payment-add-button");
      if (mixed) {
        await dialog.getByRole("button", { name: "Consumo e ajustes" }).click();
        await dialog.getByLabel("Desconto (%)", { exact: true }).fill("20");
        await dialog.getByRole("button", { name: "Aplicar desconto" }).click();
        await expect(dialog.getByTestId("payment-discount-input")).toHaveValue("2,00");
        await dialog.getByText("Justificativa do desconto").locator("input").fill("Desconto fictício");
        await dialog.getByTestId("payment-method-dinheiro").click();
        await dialog.getByTestId("payment-amount-input").fill("2,00");
        await add.click();
      }
      await dialog.getByTestId(`payment-method-${method}`).click();
      await dialog.getByRole("button", { name: /Usar saldo/ }).click();
      await expect(add).toBeDisabled();
      await dialog.getByTestId(`card-brand-${brand}`).click();
      await add.click();
      const response = page.waitForResponse(r => r.url().endsWith("/api/pdv/sale") && r.request().method() === "POST");
      await confirm.click();
      const sale = await response;
      expect(sale.ok()).toBe(true);
      const { order } = await sale.json();
      expect(order).toMatchObject({ total: mixed ? 8 : 10, discount: mixed ? 2 : 0, change: 0 });
      expect(order.payments).toHaveLength(mixed ? 2 : 1);
      expect(order.payments).toContainEqual(expect.objectContaining({ method, brand, amount: mixed ? 6 : 10 }));
      if (mixed) expect(order.payments).toContainEqual(expect.objectContaining({ method: "dinheiro", amount: 2 }));
      orderIds.add(order.id);
      await expect(dialog).toBeHidden();
      // A successful sale can open the simulated fiscal document. Close it
      // through its normal accessible action before starting the next sale.
      const invoice = page.getByTestId("invoice-dialog");
      if ((await sale.json()).invoice) {
        await expect(invoice).toBeVisible();
        await invoice.getByRole("button", { name: "Fechar", exact: true }).click();
        await expect(invoice).toBeHidden();
      }
    }
  }
  expect(orderIds.size).toBe(6);
  const closing = await page.request.post("/api/cash/close", {
    headers, data: { expected_session_id: shift.id, counted_amount: 2 },
  });
  expect(closing.ok()).toBe(true);
  expect(await closing.json()).toMatchObject({ status: "fechado", difference: 0, sales_count: 6 });
  await info.attach("bandeiras-e-fechamento", {
    body: JSON.stringify({ brands, methods, sales: orderIds.size, difference: 0, percentageDiscount: 20 }),
    contentType: "application/json",
  });
});

test("modo desconhecido bloqueia atendimento até consulta válida", async ({ page }) => {
  await page.goto("/login");
  await signInFixture(page);
  const marker = "**/__gestao/operacao-bloqueada.json";
  await page.route(marker, route => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
  await page.goto("/mesas");
  await expect(page.getByText("Não foi possível confirmar o modo de operação. Atendimento indisponível até nova consulta.")).toBeVisible();
  await expect(page.getByTestId("table-card-401")).toBeDisabled();
  await expect(page.getByTestId("new-table-open-button")).toBeEnabled();
  await page.unroute(marker);
  await page.route(marker, route => route.fulfill({ status: 404, contentType: "application/json", body: "{}" }));
  await page.getByRole("button", { name: "Consultar novamente" }).click();
  await expect(page.getByTestId("table-card-401")).toBeEnabled();
});

test("lote de mesas valida quantidade e interrompe envio parcial sem repetir", async ({ page }) => {
  await page.goto("/login");
  await signInFixture(page);
  await page.goto("/mesas");
  await page.getByTestId("new-table-open-button").click();
  const form = page.getByTestId("new-table-dialog");
  const save = form.getByTestId("new-table-save");
  await form.getByLabel("Número inicial").fill("88401");
  for (const value of ["0", "", "51", "100", "999999999999999999999"]) {
    await form.getByLabel("Quantidade").fill(value);
    await expect(save).toBeDisabled();
  }
  for (const value of ["1", "49", "50"]) {
    await form.getByLabel("Quantidade").fill(value);
    await expect(save).toBeEnabled();
  }
  await form.getByLabel("Quantidade").fill("5");
  const posted: number[] = [];
  await page.route("**/api/tables", async route => {
    if (route.request().method() !== "POST") return route.continue();
    const body = route.request().postDataJSON();
    posted.push(body.number);
    if (posted.length === 3) return route.fulfill({ status: 503, contentType: "application/json", body: "{}" });
    return route.continue();
  });
  await save.click();
  await expect(form.getByTestId("table-batch-failure")).toContainText("Confirmadas: 88401, 88402");
  await expect(form.getByTestId("table-batch-failure")).toContainText("Cadastro 88403 não confirmado. Não enviados: 2");
  await expect(save).toBeDisabled();
  expect(posted).toEqual([88401, 88402, 88403]);
});

test("ocultar consumo preserva tempo na grade e lista", async ({ page, baseURL }) => {
  await page.goto("/login");
  await signInFixture(page);
  await page.route("**/api/tables", async route => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    const tables = await response.json();
    await route.fulfill({ response, json: tables.map((t: any) => t.number === 401 ? {
      ...t, status: "ocupada", order_id: "qa-tempo-ficticio", opened_at: new Date(Date.now() - 120000).toISOString(), total: 42,
    } : t) });
  });
  await page.goto("/mesas");
  const card = page.getByTestId("table-card-401");
  await expect(card).toContainText("min");
  await page.getByLabel("Mostrar consumo", { exact: true }).uncheck();
  await expect(card).toContainText("min");
  await expect(card).not.toContainText(/42,00/);
  await page.getByRole("button", { name: "Lista", exact: true }).click();
  await expect(card).toContainText("min");
  await expect(card).not.toContainText(/42,00/);
});
