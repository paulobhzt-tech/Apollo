import { expect, test, type APIRequestContext } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

test("confirma e estorna cotas independentes com reenvio e estoque único", async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const origin = new URL(baseURL!).origin;
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  const contexts = await Promise.all([0, 1, 2].map(() => browser.newContext({ baseURL, ignoreHTTPSErrors: true })));
  const make = (request: APIRequestContext) => ({
    get: async (path: string) => {
      const response = await request.get("/api" + path);
      expect(response.ok(), await response.text()).toBe(true);
      return response.json();
    },
    send: (path: string, data: object, ref = crypto.randomUUID()) =>
      request.post("/api" + path, { headers: { Origin: origin, "Idempotency-Key": ref }, data }),
  });
  const success = async (result: Promise<Awaited<ReturnType<typeof page.request.post>>>) => {
    const response = await result;
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
  };
  try {
    await page.goto("/login");
    await signInFixture(page);
    await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
    const admin = make(page.request);
    const [cashierA, cashierB, waiter] = await Promise.all(contexts.map(async (context, index) => {
      const actor = await context.newPage();
      await actor.goto("/login");
      await signInFixture(actor, ["p40caixa1", "p40caixa2", "p40garcom"][index]);
      await expect(actor.getByTestId("apollo-ribbon")).toBeVisible();
      return { ...make(actor.request), page: actor };
    }));
    for (const actor of [cashierA, cashierB]) {
      if (!await actor.get("/cash/current")) await success(actor.send("/cash/open", { opening_amount: 100 }));
    }
    const initialA = await cashierA.get("/cash/current");
    const initialB = await cashierB.get("/cash/current");
    const stock = async () => (await admin.get("/ingredients")).find((item: { id: string }) => item.id === "p40ing").stock;
    const initialStock = await stock();
    const table = await success(admin.send("/tables", { kind: "mesa", number: 88261 }));
    const route = `/tables/${table.id}`;
    const opened = await success(waiter.send(route + "/open", { people: 4 }));
    await success(waiter.send(route + "/items", {
      order_id: opened.order_id, client_ref: crypto.randomUUID(), items: [{ product_id: "p40product", qty: 1 }],
    }));
    expect(await stock()).toBe(initialStock - 1);
    const preview = await success(admin.send(route + "/bill-allocation/preview", {
      mode: "equal", values: [0, 0, 0, 0], expected_order_id: opened.order_id,
    }));
    const division = await success(admin.send(route + "/bill-division", {
      expected_revision: preview.revision, expected_total_cents: preview.total_cents, mode: "equal",
      participants: [1, 2, 3, 4].map(index => ({ name: `Pessoa ${index}` })),
    }));
    expect(division.total_cents).toBe(1000);
    const [first, second, third, fourth] = division.shares;
    const orderRoute = `/orders/${opened.order_id}/bill-division`;
    const payRoute = (id: string) => `${orderRoute}/${id}/pay`;
    const cash = (cents: number, revision = 0, drawer = initialA.id) => ({
      expected_cash_session_id: drawer,
      amount_cents: cents, share_revision: revision, payment: { emit_invoice: false, payments: [{ method: "dinheiro", amount: cents / 100 }] },
    });
    const reference = crypto.randomUUID();
    const [paidA, paidB] = await Promise.all([
      success(cashierA.send(payRoute(first.id), cash(250), reference)),
      success(cashierB.send(payRoute(second.id), {
        amount_cents: 250, share_revision: 0, expected_cash_session_id: initialB.id,
        payment: { emit_invoice: false, payments: [
          { method: "pix", amount: 1, details: { reference: "PIX-FICTICIO-26", pix_received: true } },
          { method: "debito", amount: 1.5, brand: "visa" },
        ] },
      })),
    ]);
    expect((await success(cashierA.send(payRoute(first.id), cash(250), reference))).receipt.id).toBe(paidA.receipt.id);
    expect((await cashierA.send(payRoute(first.id), cash(200), reference)).status()).toBe(409);
    expect((await cashierB.send(payRoute(first.id), cash(100))).status()).toBe(409);
    expect((await admin.get(orderRoute)).balance_cents).toBe(500);
    expect((await waiter.send(route + "/items", {
      order_id: opened.order_id, client_ref: crypto.randomUUID(), items: [{ product_id: "p40product", qty: 1 }],
    })).status()).toBe(409);
    expect((await waiter.get(route + "/order")).status).toBe("em_quitacao");
    expect((await cashierB.send(orderRoute + "/release", {})).status()).toBe(409);
    await cashierA.page.goto("/mesas?numero=88261");
    await cashierA.page.getByTestId("table-card-88261").click();
    await cashierA.page.getByRole("button", { name: "Mais opções", exact: true }).click();
    await cashierA.page.getByRole("menuitem", { name: "Abrir quitação de cotas" }).click();
    const thirdShare = cashierA.page.getByRole("region", { name: "Pessoa 3" });
    await thirdShare.getByLabel("Valor a receber").fill("1,00");
    await thirdShare.getByRole("button", { name: "Receber cota" }).click();
    await cashierA.page.getByTestId("payment-add-button").click();
    await cashierA.page.getByTestId("payment-confirm-button").click();
    await expect(thirdShare).toContainText("Parcial");
    await expect(thirdShare).toContainText("1,50");
    await success(cashierA.send(payRoute(third.id), cash(150, 1)));
    const settled = await success(cashierB.send(payRoute(fourth.id), cash(250, 0, initialB.id)));
    expect(settled.division.balance_cents).toBe(0);
    expect(settled.division.released).toBe(false);
    const tickets = (await admin.get("/kds/tickets")).filter((ticket: { order_id: string }) => ticket.order_id === opened.order_id);
    for (const ticket of tickets) for (const status of ["preparo", "pronto", "entregue"]) {
      const response = await page.request.patch(`/api/kds/tickets/${ticket.id}`, { headers: { Origin: origin }, data: { status } });
      expect(response.ok(), await response.text()).toBe(true);
    }
    expect((await success(admin.send(orderRoute + "/release", {}))).released).toBe(true);
    const reverse = `${orderRoute}/${second.id}/payments/${paidB.receipt.id}/refund`;
    const refundReference = crypto.randomUUID();
    const refund = { amount_cents: 100, share_revision: 1, method: "pix", reason: "Estorno fictício individual" };
    const compensation = await success(admin.send(reverse, refund, refundReference));
    expect(compensation.division.balance_cents).toBe(100);
    expect((await success(admin.send(reverse, refund, refundReference))).refund.id).toBe(compensation.refund.id);
    expect((await admin.send(reverse, { ...refund, share_revision: 2 })).status()).toBe(409);
    expect((await success(cashierB.send(payRoute(second.id), cash(100, 2, initialB.id)))).division.balance_cents).toBe(0);
    expect(await stock()).toBe(initialStock - 1);
    expect((await admin.get("/tables")).find((entry: { id: string }) => entry.id === table.id).order_id).toBeNull();
    expect((await cashierA.get("/cash/current")).expected_cash).toBe(initialA.expected_cash + 5);
    expect((await cashierB.get("/cash/current")).expected_cash).toBe(initialB.expected_cash + 3.5);
    const a = await success(cashierA.send("/cash/close", { counted_amount: initialA.expected_cash + 5, expected_session_id: initialA.id }));
    const b = await success(cashierB.send("/cash/close", { counted_amount: initialB.expected_cash + 3.5, expected_session_id: initialB.id }));
    expect([a.difference, b.difference]).toEqual([0, 0]);
    if (!await admin.get("/cash/current")) await success(admin.send("/cash/open", { opening_amount: 100 }));
    const adminCash = await admin.get("/cash/current");
    const closedShiftRefund = await success(admin.send(reverse, {
      amount_cents: 150, share_revision: 3, method: "debito:visa", reason: "Estorno de turno fictício encerrado",
    }));
    expect(closedShiftRefund.refund.cash_session_id).toBe(adminCash.id);
    expect(closedShiftRefund.refund.source_cash_session_id).toBe(initialB.id);
    expect(closedShiftRefund.division.balance_cents).toBe(150);
    expect((await admin.get("/cash/current")).expected_cash).toBe(adminCash.expected_cash);
    expect((await cashierB.get("/cash/history")).find((drawer: { id: string }) => drawer.id === initialB.id).difference).toBe(0);
    expect(await stock()).toBe(initialStock - 1);
    await page.goto("/vendas");
    await page.getByTestId("tab-history-sales").click();
    await page.getByRole("button", { name: new RegExp(`^#${paidA.receipt.number} ·`) }).click();
    await page.getByRole("button", { name: "Consultar cotas e estornos" }).click();
    await expect(page.getByRole("dialog", { name: "Quitação de cotas" })).toContainText("Estorno fictício individual");
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
