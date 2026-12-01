import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

test("rejeita frações de centavo e reconcilia uma venda mista fictícia", async ({ page, baseURL }, info) => {
  const origin = new URL(baseURL!).origin;
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  await page.goto("/login");
  await signInFixture(page);
  const headers = { Origin: origin };
  const open = await page.request.post("/api/cash/open", { headers, data: { opening_amount: 100 } });
  expect([200, 400, 409]).toContain(open.status());

  const client_ref = crypto.randomUUID();
  const sale = {
    client_ref, items: [{ product_id: "p40product", qty: 1 }],
    emit_invoice: false, send_to_kitchen: false,
  };
  const invalid = await page.request.post("/api/pdv/sale", {
    headers, data: { ...sale, payments: [{ method: "dinheiro", amount: 5.004 }, { method: "credito", brand: "visa", amount: 4.996 }] },
  });
  expect(invalid.status()).toBe(400);
  expect(await invalid.json()).toEqual({ detail: "Informe cada pagamento em reais e centavos" });

  const data = { ...sale, payments: [{ method: "dinheiro", amount: 5.01 }, { method: "credito", brand: "visa", amount: 4.99 }] };
  const valid = await page.request.post("/api/pdv/sale", { headers, data });
  expect(valid.ok()).toBe(true);
  const { order } = await valid.json();
  expect(order).toMatchObject({ total: 10, change: 0, payments: data.payments, stock_completion: "complete" });
  const replay = await page.request.post("/api/pdv/sale", { headers, data });
  expect(replay.ok()).toBe(true);
  expect((await replay.json()).order.id).toBe(order.id);

  await page.goto("/vendas");
  await page.getByTestId("tab-history-sales").click();
  const history = page.getByRole("region", { name: "Selecionar venda" });
  const saleRow = history.getByRole("button", { name: new RegExp(`^#${order.number} ·`) });
  await expect(saleRow.getByText("Pago", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("venda-mista.png"), animations: "disabled" });

  if (open.ok()) {
    const { id } = await open.json();
    const closed = await page.request.post("/api/cash/close", {
      headers, data: { counted_amount: 105.01, expected_session_id: id },
    });
    expect(closed.ok()).toBe(true);
    expect((await closed.json()).difference).toBe(0);
  }
});
