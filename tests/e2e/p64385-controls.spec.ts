import {test,expect} from "@playwright/test";
import {signInFixture} from "./fictitious-mfa";

test.beforeEach(async ({page,baseURL})=>{
  if(!baseURL || new URL(baseURL).hostname!=="127.0.0.1" ||
    !/^apollo-autoqa-[0-9a-f]{10}-app$/.test(process.env.APOLLO_QA_FIXTURE_CONTAINER??""))
    throw Error("Somente laboratório descartável");
  await page.goto("/login");
  await signInFixture(page);
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
});

for (const [route,trigger,dialog] of [
  ["produtos","new-product-button","product-dialog"],
  ["estoque","new-ingredient-button","ingredient-dialog"],
  ["contas-pagar","bill-new-button","bill-dialog"],
  ["contas-receber","bill-new-button","bill-dialog"],
  ["funcionarios","new-employee-button","employee-dialog"],
  ["config","printer-new-button","printer-dialog"],
]) test(route+" abre e cancela sem gravar",async({page})=>{
  await page.goto("/"+route);
  if(route==="config") await page.getByTestId("config-tab-printers").click();
  const writes:string[]=[];
  page.on("request",r=>{
    if(["POST","PUT","PATCH","DELETE"].includes(r.method()) &&
      /^\/api\/(products|ingredients|bills|employees|printers)(\/|$)/.test(new URL(r.url()).pathname))writes.push(r.method());
  });
  await page.getByTestId(trigger).click();
  const panel=page.getByTestId(dialog);
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(page.getByTestId(trigger)).toBeVisible();
  expect(writes).toEqual([]);
});

test("catálogo, busca, abas e exportação CSV",async({page})=>{
  await page.goto("/produtos");
  for(const tab of ["categorias","ambientes","produtos"]){
    const btn=page.getByTestId("tab-"+tab);
    await btn.click();
    await expect(btn).toHaveAttribute("aria-selected","true");
  }
  const search=page.getByTestId("products-search");
  await search.fill("sem-resultado-p64385");
  await expect(page.locator('[data-testid^="product-row-"]')).toHaveCount(0);
  await search.clear();
  await expect(page.locator('[data-testid^="product-row-"]').first()).toBeVisible();
  const file=page.waitForEvent("download",{timeout:10000});
  await page.getByTestId("products-export-csv").click();
  const download=await file;
  expect(download.suggestedFilename()).toMatch(/\.csv$/i);
  expect(await download.failure()).toBeNull();
});

test("abas de estoque e formulário de produção",async({page})=>{
  await page.goto("/estoque");
  for(const tab of ["compras","inventario","movimentacoes","producao","insumos"]){
    const btn=page.getByTestId("tab-"+tab);
    await btn.click();
    await expect(btn).toHaveAttribute("aria-selected","true");
    if(tab==="producao") await expect(page.getByTestId("production-batch-form")).toBeVisible();
  }
});

test("seleção em lote nunca envia produtos ocultos",async({page})=>{
  await page.goto("/produtos");
  const all=page.getByTestId("product-select-all");
  const search=page.getByTestId("products-search");
  const rows=page.locator('[data-testid^="product-row-"]');
  await expect(rows).toHaveCount(3);
  await all.click();
  await search.fill("Espetinho P40");
  await expect(rows).toHaveCount(1);
  await expect(page.getByTestId("product-bulk-bar")).toBeHidden();
  await all.click();
  await expect(page.getByTestId("product-bulk-bar")).toContainText("1 produto(s)");
  await search.clear();
  await expect(page.getByTestId("product-bulk-bar")).toBeHidden();
  await search.fill("Bebida P41");
  await all.click();
  await page.route("**/api/products/bulk-delete",route=>route.fulfill({json:{message:"Teste interceptado"}}));
  page.once("dialog",d=>d.accept());
  const request=page.waitForRequest("**/api/products/bulk-delete",{timeout:8000});
  await page.getByTestId("product-bulk-delete-button").click();
  expect((await request).postDataJSON()).toEqual({ids:["p41drink"]});
});
