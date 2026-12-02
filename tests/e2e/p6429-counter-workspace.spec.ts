import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

const base = process.env.APOLLO_E2E_BASE_URL || "https://127.0.0.1:8001";

test("maximizes the counter while keeping the sale draft and shortcuts available", async ({ page }, info) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(base);
  await signInFixture(page, "p40caixa1");
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  await page.goto(base + "/pdv");
  await page.getByTestId("product-card-p40product").click();
  const ribbon = page.getByTestId("apollo-ribbon");
  const checkout = page.getByTestId("pdv-checkout-button");
  const subtotal = page.getByTestId("pdv-subtotal");
  const amount = await subtotal.innerText();

  await expect(ribbon).toBeVisible();
  await page.screenshot({ path: info.outputPath("balcao-com-navegacao.png") });
  await page.getByRole("button", { name: "Maximizar atendimento" }).click();
  await expect(ribbon).toBeHidden();
  await expect(checkout).toBeInViewport({ ratio: 1 });
  await expect(subtotal).toHaveText(amount);
  await page.screenshot({ path: info.outputPath("balcao-maximizado.png") });

  await page.getByText("Atalhos do balcão", { exact: true }).click();
  await expect(page.getByText(/F2 pagamento · F3 buscar/)).toBeVisible();
  await page.keyboard.press("F3");
  await expect(page.getByTestId("product-search-input")).toBeFocused();
  await page.keyboard.press("F2");
  await expect(page.getByTestId("payment-dialog")).toBeVisible();
  await page.getByTestId("payment-dialog").getByRole("button", { name: "Cancelar", exact: true }).click();

  await page.getByRole("button", { name: "Restaurar navegação" }).click();
  await expect(ribbon).toBeVisible();
  await expect(subtotal).toHaveText(amount);
});
