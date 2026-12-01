import { signInFixture } from "./fictitious-mfa";
import { expect, test } from "@playwright/test";

const base = process.env.APOLLO_E2E_BASE_URL || "https://127.0.0.1:8001";
const side = process.env.APOLLO_P647_SIDE;
const modern = ["p649", "p6410", "p6411", "p6412", "p6413", "p6412sync", "p6414", "p6415", "p6418", "p6419", "p6420", "p64201", "p64202"].includes(side ?? "");
test.skip(!["p646", "p647", "p648", "p649", "p6410", "p6411", "p6412", "p6413", "p6412sync", "p6414", "p6415", "p6418", "p6419", "p6420", "p64201", "p64202"].includes(side ?? ""), "Executar somente na comparação com banco descartável.");

test("captures the same populated screens in each version", async ({ page }, info) => {
  test.setTimeout(120_000);
  expect(new URL(base).hostname).toBe("127.0.0.1");
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(base + "/login");
  if (modern) {
    const login = page.getByTestId("pin-panel");
    await expect(login).toBeVisible();
    expect(await login.evaluate((element) => element.scrollHeight <= element.clientHeight + 2)).toBe(true);
    await page.screenshot({ path: info.outputPath(`${side}-login.png`), animations: "disabled" });
  }
  if (side === "p64201") await expect(page.getByLabel("Usuário", { exact: true })).toBeFocused();
  await signInFixture(page);
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();

  async function post(path: string, data: object) {
    const response = await page.request.post(base + "/api" + path, { headers: { Origin: base }, data });
    expect(response.ok(), `${path}: ${response.status()}`).toBe(true);
    return response.json();
  }
  async function capture(name: string, fullPage = false) {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2)).toBe(true);
    await page.screenshot({ path: info.outputPath(`${side}-${name}.png`), animations: "disabled", fullPage });
  }

  await post("/cash/open", { opening_amount: 50 });
  await post("/cash/movement", { type: "suprimento", amount: 10, note: "Conferência visual fictícia", client_ref: crypto.randomUUID() });
  const table = await post("/tables/p40table401/open", { people: 2, customer_name: "Cliente fictício" });
  await post("/tables/p40table401/items", {
    order_id: table.order_id,
    client_ref: crypto.randomUUID(),
    items: [{ product_id: "p40product", qty: 2 }, { product_id: "p41drink", qty: 1 }, { product_id: "p41portion", qty: 1 }],
  });
  await post("/pdv/sale", {
    client_ref: crypto.randomUUID(),
    items: [{ product_id: "p40product", qty: 1 }],
    payments: [{ method: "dinheiro", amount: 5 }, { method: "pix", amount: 5 }],
    emit_invoice: false,
  });
  await page.goto(base + "/");
  await expect(page.getByTestId("stat-revenue")).toContainText("10,00");
  await expect(page.getByTestId("daily-goal-value")).toBeVisible();
  await expect(page.getByTestId("executive-metric-1")).toBeVisible();
  await capture("painel-gerencial", true);
  await page.goto(base + "/mesas");
  await expect(page.getByTestId("table-card-401")).toBeVisible();
  await capture("mesas");
  if (side === "p64201") {
    await page.getByRole("button", { name: "Recolher atalhos" }).click();
    await expect(page.locator("#apollo-ribbon-shortcuts")).toBeHidden();
    await page.getByRole("button", { name: "Mostrar atalhos" }).click();
    await expect(page.locator("#apollo-ribbon-shortcuts")).toBeVisible();
  }
  await page.getByTestId("table-card-401").click();
  await expect(page.getByTestId("table-order-total")).toContainText("40,00");
  if (side === "p64201") {
    const workspace = page.getByTestId("table-sheet");
    await expect(workspace).toHaveAttribute("data-layout", "wide");
    await page.getByRole("button", { name: "Centralizar área de atendimento" }).click();
    await expect(workspace).toHaveAttribute("data-layout", "centered");
    await page.getByRole("button", { name: "Expandir área de atendimento" }).click();
    await expect(workspace).toHaveAttribute("data-layout", "wide");
    await page.keyboard.press("F3");
    await expect(workspace.getByTestId("table-product-search")).toBeFocused();
    await capture("atendimento-amplo");
  }
  if (side === "p64201" || side === "p6420") {
    await page.getByTestId("request-bill-button").click();
    const bill = page.getByTestId("prebill-dialog");
    await expect(bill.getByTestId("prebill-subtotal")).toContainText("40,00");
    await expect(bill.getByRole("link", { name: "Compartilhar pré-conta pelo WhatsApp" })).toBeInViewport({ ratio: 1 });
    await bill.getByLabel("Dividir por", { exact: true }).selectOption("people");
    await bill.getByTestId("prebill-people-input").fill("2");
    await expect(bill.getByTestId("prebill-per-person")).toBeVisible();
    await capture("pre-conta");
    await bill.getByRole("button", { name: "Fechar", exact: true }).click();
  }
  await page.getByTestId("add-items-button").click();
  await expect(page.getByTestId("product-card-p40product")).toBeVisible();
  await capture("atendimento");
  await page.getByTestId("close-table-button").click();
  const popup = page.getByTestId("payment-dialog");
  await expect(popup).toBeVisible();
  if (side === "p64201" || side === "p64202") {
    await popup.getByRole("button", { name: /^R\$\s*50,00$/ }).click();
    await popup.getByTestId("payment-add-button").click();
    await expect(popup.getByTestId("payment-change")).toContainText("6,00");
    await capture("pagamento-troco");
    await popup.getByTestId("payment-remove-0").click();
    await popup.getByRole("button", { name: /^R\$\s*5,00$/ }).click();
    await popup.getByRole("button", { name: "Zerar valor" }).click();
    await expect(popup.getByTestId("payment-add-button")).toBeDisabled();
    await popup.getByRole("button", { name: /Usar saldo/ }).click();
    await expect(popup.getByTestId("payment-amount-input")).toHaveValue("44,00");
    await capture("pagamento-cedulas");
    await popup.getByTestId("payment-method-pix").click();
    await popup.getByRole("button", { name: /Usar saldo/ }).click();
    await expect(popup.getByTestId("payment-add-button")).toBeDisabled();
    await popup.getByLabel("ID da transação PIX").fill("PIX-FICTICIO-COMPARACAO");
    await expect(popup.getByTestId("payment-add-button")).toBeDisabled();
    await popup.getByRole("checkbox", { name: /Confirmei/ }).click();
    await expect(popup.getByTestId("payment-add-button")).toBeEnabled();
    await capture("pagamento-pix");
    await popup.getByTestId("payment-method-dinheiro").click();
    await popup.getByRole("button", { name: "Consumo e ajustes" }).click();
    await popup.getByTestId("payment-discount-input").fill("100");
    await expect(popup.getByTestId("payment-total")).toContainText("43,00");
    await capture("pagamento-desconto");
    await popup.getByTestId("payment-discount-input").clear();
    await expect(popup.getByTestId("payment-total")).toContainText("44,00");
    await popup.getByRole("button", { name: "Pagamento", exact: true }).click();
  }
  await popup.getByRole("button", { name: /^R\$\s*10,00$/ }).click();
  await popup.getByTestId("payment-add-button").click();
  await popup.getByTestId("payment-method-credito").click();
  await popup.getByTestId("card-brand-visa").click();
  await popup.getByTestId("payment-add-button").click();
  await expect(popup.getByTestId("payment-confirm-button")).toBeEnabled();
  await capture("pagamento-misto");
  if (side === "p6419" || side === "p6420" || side === "p64201" || side === "p64202") {
    const themes = ["light", "dark"] as const;
    const screens = [
      { name: "desktop", width: 1366, height: 768 },
      { name: "tablet", width: 800, height: 600 },
      { name: "celular", width: 390, height: 844 },
    ];
    for (const theme of themes) {
      await page.evaluate((theme) => {
        document.documentElement.classList.toggle("dark", theme === "dark");
        document.documentElement.classList.toggle("light", theme === "light");
        document.documentElement.style.colorScheme = theme;
      }, theme);
      for (const { name, width, height } of screens) {
        await page.setViewportSize({ width, height });
        await expect(popup.getByTestId("payment-confirm-button")).toBeInViewport({ ratio: 1 });
        await capture(`pagamento-${name}-${theme}`);
      }
    }
    await page.setViewportSize({ width: 1366, height: 768 });
  }
  await popup.getByRole("button", { name: "Cancelar", exact: true }).click();

  if (side !== "p646") {
    await page.getByRole("button", { name: "Mais opções" }).click();
    if (modern) {
      const options = page.getByTestId("table-more-options");
      await expect(options).toBeInViewport({ ratio: 1 });
      expect(await options.evaluate((element) => element.scrollHeight <= element.clientHeight + 2)).toBe(true);
      await capture("mais-opcoes");
    }
    if (side === "p6414") {
      await page.evaluate(() => {
        window.open = (url) => {
          document.documentElement.dataset.sharedOrder = String(url);
          return null;
        };
      });
      await page.getByRole("menuitem", { name: "Compartilhar resumo no WhatsApp" }).click();
      const shared = new URL((await page.locator("html").getAttribute("data-shared-order"))!);
      expect(shared.origin).toBe("https://wa.me");
      expect(shared.searchParams.get("text")).toContain("2 × Espetinho P40");
      expect(shared.searchParams.get("text")).not.toContain("Cliente fictício");
      await page.getByRole("button", { name: "Mais opções" }).click();
    }
    await page.getByRole("menuitem", { name: "Dividir por cliente ou itens" }).click();
  } else {
    await page.getByRole("button", { name: "Dividir por cliente ou itens" }).click();
  }
  const split = page.getByRole("dialog", { name: "Divisão da conta por itens" });
  const quantity = split.getByRole("spinbutton").first();
  if (side === "p6419") {
    await quantity.fill("1");
    await quantity.clear();
    await expect(quantity).toHaveValue("");
    await expect(split.getByRole("button", { name: "Calcular divisão" })).toBeDisabled();

    await quantity.fill(String(Number(await quantity.getAttribute("max")) + 1));
    await split.getByRole("button", { name: "Calcular divisão" }).click();
    await expect(split.getByRole("button", { name: "Receber itens selecionados" })).toHaveCount(0);
    expect(await quantity.evaluate((input: HTMLInputElement) => input.validity.rangeOverflow)).toBe(true);
  }
  await quantity.fill("1");
  await split.getByRole("button", { name: "Calcular divisão" }).click();
  await expect(split.getByRole("button", { name: "Receber itens selecionados" })).toBeVisible();
  await capture("divisao");
  await split.getByRole("button", { name: "Fechar", exact: true }).click();

  await page.goto(base + "/pdv");
  await page.getByTestId("product-card-p40product").click();
  await expect(page.getByTestId("pdv-subtotal")).toContainText("10,00");
  await capture("balcao");
  await page.goto(base + "/caixa");
  await expect(page.getByRole("table", { name: "Movimentações manuais do turno" })).toContainText("Conferência visual fictícia");
  if (side === "p64201") {
    await page.getByRole("button", { name: "Fechamento", exact: true }).click();
    await expect(page.getByRole("region", { name: "Fechamento", exact: true })).toBeFocused();
  }
  await capture("caixa");
  await page.getByTestId("theme-toggle").click();
  await expect(page.locator("html")).toHaveClass(/(?:^| )light(?: |$)/);
  await capture("caixa-claro");
  await page.goto(base + "/estoque");
  await expect(page.getByTestId("ingredient-row-p40ing")).toBeVisible();
  await capture("estoque");
  if (side === "p64201" || side === "p64202") {
    await page.getByTestId("tab-movimentacoes").click();
    if (side === "p64202") {
      await page.getByLabel("Insumo da movimentação").selectOption("p40ing");
      await page.getByLabel("Tipo da movimentação").selectOption("perda");
      await expect(page.getByText("Nenhuma movimentação para os filtros atuais.")).toBeVisible();
      await page.getByLabel("Tipo da movimentação").selectOption("venda");
      await expect(page.getByRole("cell", { name: /Baixa por venda/ }).first()).toBeVisible();
    }
    await capture("estoque-movimentacoes");
  }
  await page.getByTestId("tab-compras").click();
  await expect(page.getByRole("heading", { name: "Registrar compra" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Fornecedor fictício" })).toHaveCount(3);
  await capture("compras");
  await page.goto(base + "/cozinha");
  await expect(page.getByTestId("kds-column-novo").getByText("Espetinho P40", { exact: true }).first()).toBeVisible();
  await capture("kds");
  if (side === "p64201") {
    await page.getByLabel("Etapa", { exact: true }).selectOption("novo");
    await expect(page.getByTestId("kds-column-preparo")).toHaveCount(0);
    await capture("kds-etapa");
    await page.getByLabel("Etapa", { exact: true }).selectOption("all");
  }
  await page.goto(base + "/financeiro");
  await expect(page.getByTestId("dre-gross")).toContainText("10,00");
  await capture("financeiro");
  await page.goto(base + "/config");
  await expect(page.getByTestId("config-tab-printers")).toBeVisible();
  await capture("configuracoes");
  if (side === "p64201") {
    await page.getByTestId("config-tab-sync").click();
    await expect(page).toHaveURL(/tab=sync/);
    await page.reload();
    await expect(page.getByTestId("config-tab-sync")).toHaveAttribute("aria-selected", "true");
    await page.getByText("Central Apollo Smart Sync", { exact: true }).click();
    await page.getByLabel("Mostrar só dispositivos com pendências").check();
    await expect(page.getByText("Nenhum dispositivo com pendências.")).toBeVisible();
    await capture("configuracoes-sync");
    await page.getByTestId("config-tab-printers").click();
  }
  if (modern) {
    const printer = await post("/printers", { name: "Impressora fictícia", device_name: "Fila de laboratório", active: false });
    await page.reload();
    const row = page.getByTestId(`printer-card-${printer.id}`);
    await expect(row).toContainText("Fila de laboratório");
    await row.getByRole("button", { name: "Editar" }).click();
    const printerDialog = page.getByTestId("printer-dialog");
    await expect(printerDialog).toBeVisible();
    await printerDialog.getByRole("button", { name: "Fechar", exact: true }).click();
    await capture("configuracoes-impressoras");

    await page.goto(base + "/produtos");
    const search = page.getByTestId("products-search");
    await search.fill("Espetinho P40");
    const product = page.getByRole("row").filter({ hasText: "Espetinho P40" });
    await expect(product).toBeVisible();
    await product.getByRole("checkbox").check();
    await expect(product).toHaveAttribute("data-state", "selected");
    await capture("produtos-selecao");
    if (side === "p64202") {
      await search.clear();
      const category = page.getByLabel("Filtrar por categoria");
      await category.selectOption("p41catdrink");
      await expect(product).toHaveCount(0);
      await expect(page.getByTestId("product-bulk-bar")).toContainText("0 visível");
      await capture("produtos-categoria");
      await category.selectOption("p40cat");
      await expect(product.getByRole("checkbox")).toBeChecked();
      await product.getByRole("button", { name: "Editar Espetinho P40" }).click();
      await page.getByTestId("product-dialog").getByRole("button", { name: "Fechar", exact: true }).click();
      await expect(product.getByRole("checkbox")).toBeChecked();
    }
    if (side === "p64201") {
      await product.getByRole("button", { name: "Editar Espetinho P40" }).click();
      const dialog = page.getByTestId("product-dialog");
      await dialog.getByRole("tab", { name: /Ficha técnica/ }).click();
      await expect(dialog.getByTestId("product-save-button")).toBeInViewport({ ratio: 1 });
      await expect(dialog.getByTestId("recipe-line-p40ing")).toBeVisible();
      await capture("ficha-tecnica");
      await dialog.getByRole("button", { name: "Fechar", exact: true }).click();
    }
    await page.setViewportSize({ width: 1024, height: 640 });
    await capture("produtos-1024");
    await page.goto(base + "/vendas");
    await page.getByTestId("history-search-input").fill("Espetinho P40");
    await expect(page.getByRole("row").filter({ hasText: "Espetinho P40" }).first()).toBeVisible();
    await capture("historico-vendas");
    if (side === "p64201" || side === "p64202") {
      await page.getByTestId("tab-history-sales").click();
      if (side === "p64202") {
        const selection = page.getByRole("region", { name: "Selecionar venda" });
        await selection.getByRole("button", { name: /Pago/ }).click();
        await expect(page.getByTestId(/^history-sale-/)).toContainText("10,00");
        await selection.getByRole("button", { name: /Em aberto/ }).click();
        await expect(page.getByTestId(/^history-sale-/)).toContainText("40,00");
      }
      await capture("venda-detalhes");
      await page.goto(base + "/impressao");
      if (side === "p64202") {
        await page.getByRole("button", { name: "Prévia térmica", exact: true }).first().click();
        await expect(page.getByRole("dialog", { name: /Prévia térmica/ })).toBeVisible();
        await expect(page.frameLocator('iframe[title="Visualização do ticket"]').getByText(/Espetinho P40/)).toBeVisible();
      }
      await capture("impressao-termica");
      await page.goto(base + "/vendas");
    }
    if (side === "p64201") {
      await page.getByLabel("Situação", { exact: true }).selectOption("cancelado");
      await expect(page.getByText("Nenhum item encontrado.")).toBeVisible();
      await page.getByRole("button", { name: "Limpar filtros" }).click();
      await expect(page.getByTestId("history-search-input")).toHaveValue("");
      await page.goto(base + "/impressao");
      await page.getByLabel("Só pendentes de conferência").check();
      await expect(page.getByText("Nenhum ticket pendente de conferência.")).toBeVisible();
      await capture("impressao-filtro");
      await page.goto(base + "/funcionarios");
      await page.getByLabel("Localizar colaborador").fill("p40caixa1");
      await expect(page.getByTestId("employee-card-p40caixa1")).toBeVisible();
      await expect(page.getByTestId("employee-card-p40caixa2")).toHaveCount(0);
      await capture("colaboradores-filtro");
    }
    if (side === "p64201" || side === "p64202") {
      await page.goto(base + "/contas-pagar");
      await page.getByTestId("bill-filter-vencido").click();
      await expect(page.getByTestId("bills-empty")).toBeVisible();
      if (side === "p64202") {
        await page.getByLabel("Vencimento inicial").fill("2099-02-01");
        await page.getByLabel("Vencimento final").fill("2099-01-01");
        await expect(page.getByText("O vencimento final deve ser igual ou posterior ao inicial.")).toBeVisible();
        await page.getByLabel("Vencimento final").fill("2099-03-01");
        await expect(page.getByTestId("bill-filter-vencido")).toHaveAttribute("aria-pressed", "true");
        await capture("contas-periodo");
        await page.getByRole("button", { name: "Limpar período" }).click();
        await expect(page.getByLabel("Vencimento inicial")).toHaveValue("");
      } else {
        await capture("contas-periodo");
      }
    }
  }
});
