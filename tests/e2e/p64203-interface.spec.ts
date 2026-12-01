import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

test("valida diagnóstico, períodos, atendimento, histórico e reconciliação da fila", async ({ page, baseURL }, info) => {
  test.setTimeout(120_000);
  const origin = new URL(baseURL!).origin;
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  const candidate = process.env.APOLLO_P64203_BASELINE !== "1";
  const capture = (name: string) => page.screenshot({ path: info.outputPath(name + ".png"), animations: "disabled" });
  async function post(path: string, data: object) {
    const response = await page.request.post("/api" + path, { headers: { Origin: origin }, data });
    expect(response.ok(), `${path}: ${response.status()}`).toBe(true);
    return response.json();
  }
  await page.goto("/login");
  await signInFixture(page);
  await page.goto("/config?tab=sistema");
  const diagnostic = page.getByRole("region", { name: "Diagnóstico técnico" });
  await expect(diagnostic).toContainText("Disponível");
  if (candidate) {
    await expect(diagnostic).toContainText(origin);
    await expect(diagnostic).toContainText("Não autorizada");
    await diagnostic.getByRole("button", { name: "Verificar novamente" }).click();
  }
  await capture("diagnostico-terminal");
  await post("/cash/open", { opening_amount: 100 });
  const sale = () => post("/pdv/sale", {
    client_ref: crypto.randomUUID(), items: [{ product_id: "p40product", qty: 1 }],
    payments: [{ method: "dinheiro", amount: 10 }], emit_invoice: false, send_to_kitchen: false,
  });
  await sale();
  const cancelled = await sale();
  await post(`/orders/${cancelled.order.id}/cancel`, { reason: "Cancelamento visual fictício" });
  const table = await post("/tables/p40table401/open", { people: 2 });
  await post("/tables/p40table401/items", {
    order_id: table.order_id, client_ref: crypto.randomUUID(),
    items: [{ product_id: "p40product", qty: 1, notes: "Observação fictícia para conferência" }],
  });
  await page.goto("/vendas");
  await page.getByTestId("tab-history-sales").click();
  const history = page.getByRole("region", { name: "Selecionar venda" });
  for (const status of ["Pago", "Em aberto", "Estornado"]) await expect(history.getByText(status, { exact: true })).toBeVisible();
  await capture("historico-tres-estados");

  await page.goto("/mesas");
  await page.getByTestId("table-card-401").click();
  await page.getByTestId("table-details-trigger").click();
  await page.getByTestId("table-rename-input").fill("Varanda de laboratório");
  await page.getByTestId("table-rename-save").click();
  await expect(page.getByTestId("table-sheet-title")).toContainText("401");
  await expect(page.getByTestId("table-order-total")).toContainText("10,00");
  await expect(page.getByTestId("table-rename-input")).toHaveValue("Varanda de laboratório");
  await capture("mesa-dados");

  const tickets = await (await page.request.get("/api/kds/tickets")).json();
  const ticket = tickets.find((row: { order_id: string }) => row.order_id === table.order_id);
  expect(ticket).toBeTruthy();
  const endpoint = `/kds/tickets/${ticket.id}`;
  const attempt = await post(endpoint + "/print-attempt", { station: "cozinha" });
  await post(endpoint + "/print-result", { station: "cozinha", attempt_id: attempt.id, outcome: "spooler_accepted" });
  await page.goto("/impressao");
  await page.getByLabel("Só pendentes de conferência").check();
  const record = page.getByTestId(`print-recent-${ticket.order_number}`);
  await expect(record).toContainText("Aceito pelo spooler");
  await capture("impressao-spooler");
  page.once("dialog", dialog => dialog.accept());
  await record.getByRole("button", { name: "Confirmar saída" }).click();
  await expect(record).toHaveCount(0);
  await page.getByLabel("Só pendentes de conferência").uncheck();
  await expect(record).toContainText("Conferido no papel");
  await capture("impressao-conferida-emulacao");

  await page.goto("/financeiro");
  await expect(page.getByTestId("dre-gross")).toContainText("10,00");
  await page.setViewportSize({ width: 800, height: 600 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2)).toBe(true);
  await capture("financeiro-com-vendas");
  await page.getByTestId("dre-start-input").fill("2099-01-01");
  await page.getByTestId("dre-end-input").fill("2099-01-02");
  await expect(page.getByTestId("dre-gross")).toContainText("0,00");
  await expect(page.getByText("Nenhuma venda paga no período.")).toBeVisible();
  await capture("financeiro-sem-vendas");
});
