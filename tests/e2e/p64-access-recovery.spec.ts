import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

test("routes a login recovery through mobile administration and mandatory replacement", async ({ browser, page, baseURL }) => {
  test.setTimeout(90_000);
  test.skip(process.env.APOLLO_ACCESS_LAB_DELIVERY !== "1", "Requer canal de laboratório em loopback");
  const origin = new URL(baseURL!).origin;
  const username = "acesso-e2e-" + Date.now();
  const password = "Senha-E2E-Access-Inicial!";
  const replacement = "Senha-E2E-Access-Substituta!";
  await page.goto("/login");
  await signInFixture(page);
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  const created = await page.request.post("/api/employees", {
    headers: { Origin: origin },
    data: { name: "Colaborador fictício", role: "caixa", username, password, pin: "837291",
      work_access: { employment: "temporario", ends_at: new Date(Date.now() + 86_400_000).toISOString() } },
  });
  expect(created.status(), await created.text()).toBe(200);

  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    const worker = await context.newPage();
    worker.setDefaultTimeout(15_000);
    await worker.goto("/login");
    await worker.getByTestId("forgot-password-link").click();
    const form = worker.getByRole("dialog", { name: "Recuperar acesso" });
    await form.getByLabel("Identificador do usuário").fill(username);
    await form.getByLabel("Motivo", { exact: true }).fill("Perda fictícia da senha");
    await form.getByRole("button", { name: "Solicitar recuperação" }).click();
    await expect(form.getByRole("status")).toContainText("Guarde o protocolo");
    const protocol = (await form.getByRole("status").textContent())?.match(/[0-9a-f]{32}/)?.[0];
    expect(protocol).toBeDefined();

    await page.goto("/admin-mobile");
    await page.getByText("Solicitações de recuperação de acesso", { exact: true }).click();
    const row = page.getByRole("article").filter({ hasText: username });
    await expect(row).toContainText("Recebida");
    await row.getByRole("button", { name: "Pedir verificação" }).click();
    await expect(row).toContainText("Verificação de identidade");
    page.once("dialog", dialog => dialog.accept());
    await row.getByRole("button", { name: "Autorizar emissão" }).click();
    await row.getByRole("button", { name: "Emitir para senha" }).click();
    const secret = page.getByTestId("temporary-credential");
    await expect(secret).toBeVisible();
    const credential = (await secret.textContent())!;
    await page.getByRole("button", { name: "Ocultar credencial" }).click();
    await expect(secret).toHaveCount(0);

    await form.getByRole("button", { name: "Já tenho uma credencial temporária" }).click();
    await expect(form.getByLabel("Protocolo", { exact: true })).toHaveValue(protocol!);
    await form.getByLabel("Credencial temporária", { exact: true }).fill(credential);
    await form.getByRole("button", { name: "Validar credencial" }).click();
    await expect(form.getByLabel("Nova senha", { exact: true })).toBeVisible();
    expect((await worker.request.get("/api/auth/me")).status()).toBe(401);
    await form.getByLabel("Nova senha", { exact: true }).fill(replacement);
    await form.getByRole("button", { name: "Salvar nova credencial" }).click();
    await expect(form.getByRole("status")).toContainText("Credencial alterada");
    await form.getByRole("button", { name: "Fechar", exact: true }).click();

    await worker.getByLabel("Usuário", { exact: true }).fill(username);
    await worker.getByLabel("Senha", { exact: true }).fill(replacement);
    await worker.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(worker.getByTestId("apollo-ribbon")).toBeVisible();
    expect((await worker.request.get("/api/auth/me")).status()).toBe(200);
  } finally {
    await context.close();
  }
});

test("keeps a queued table draft through expiration and authorized renewal", async ({ browser, page, baseURL }) => {
  test.setTimeout(90_000);
  test.skip(process.env.APOLLO_ACCESS_LAB_DELIVERY !== "1", "Requer banco de laboratório em loopback");
  const origin = new URL(baseURL!).origin;
  await page.goto("/login");
  await signInFixture(page);
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  const username = "fila-e2e-" + Date.now();
  const password = "Senha-E2E-Access-Fila!";
  const adminPost = await page.request.post("/api/employees", { headers: { Origin: origin },
    data: { name: "Fila fictícia", role: "caixa", username, password, pin: "837292" } });
  expect(adminPost.ok()).toBe(true);
  const employee = await adminPost.json();
  const policy = (ends: number) => page.request.put("/api/employees/" + employee.id, {
    headers: { Origin: origin }, data: { work_access: { employment: "temporario", ends_at: new Date(ends).toISOString() } },
  });
  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  const vaultPassword = "Cofre-Ficticio-Apollo-Access";
  try {
    const worker = await context.newPage();
    worker.setDefaultTimeout(15_000);
    const logIn = async () => {
      await worker.goto("/login");
      await worker.getByLabel("Usuário", { exact: true }).fill(username);
      await worker.getByLabel("Senha", { exact: true }).fill(password);
      await worker.getByRole("button", { name: "Entrar", exact: true }).click();
    };
    await logIn();
    await expect(worker.getByTestId("apollo-ribbon")).toBeVisible();
    await worker.goto("/mesas-offline");
    const unlock = async () => {
      await worker.getByLabel("Senha local").fill(vaultPassword);
      await worker.getByRole("button", { name: "Abrir cofre" }).click();
    };
    await unlock();
    await expect(worker.getByRole("heading", { name: "Pedidos pendentes (0)" })).toBeVisible();
    await worker.route("**/api/offline/tables", route =>
      route.fulfill({ status: 503, json: { detail: "Interrupção fictícia" } }));
    await worker.getByLabel("Número", { exact: true }).fill("9795");
    await worker.getByLabel("Produto").selectOption("p40product");
    await worker.getByRole("button", { name: "Adicionar item" }).click();
    await worker.getByRole("button", { name: "Salvar pedido no dispositivo" }).click();
    await expect(worker.getByRole("heading", { name: "Pedidos pendentes (1)" })).toBeVisible();
    expect((await policy(Date.now() - 60_000)).ok()).toBe(true);
    await logIn();
    await expect(worker.getByRole("alert")).toContainText("Acesso indisponível");
    expect((await worker.request.get("/api/offline/table-profile")).status()).toBe(401);
    expect((await policy(Date.now() + 86_400_000)).ok()).toBe(true);
    await logIn();
    await expect(worker.getByTestId("apollo-ribbon")).toBeVisible();
    await worker.goto("/mesas-offline");
    await unlock();
    await expect(worker.getByRole("heading", { name: "Pedidos pendentes (1)" })).toBeVisible();
    await expect(worker.getByRole("button", { name: "Salvar pedido no dispositivo" })).toHaveCount(0);
    await worker.unroute("**/api/offline/tables");
    await worker.getByRole("button", { name: "Enviar após reconectar" }).click();
    await expect(worker.getByRole("heading", { name: "Pedidos pendentes (0)" })).toBeVisible({ timeout: 30000 });
  } finally {
    await context.close();
  }
});
