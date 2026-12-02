import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

const base = process.env.APOLLO_E2E_BASE_URL || "https://127.0.0.1:8001";
const side = process.env.APOLLO_P647_SIDE;
test.skip(side !== "p6427" && side !== "p6428", "Requer bancos descartáveis separados para comparação.");

test("compare o lançamento em dinheiro e a conferência manual de PIX", async ({ page }, info) => {
  expect(new URL(base).hostname).toBe("127.0.0.1");
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(base);
  await signInFixture(page);
  const shift = await page.request.post(base + "/api/cash/open", {
    data: { opening_amount: 0, note: "Comparação visual fictícia" },
    headers: { Origin: base },
  });
  expect(shift.ok()).toBe(true);
  await page.goto(base + "/pdv");
  await page.getByTestId("product-card-p40product").click();
  await page.getByTestId("pdv-checkout-button").click();

  const dialog = page.getByTestId("payment-dialog");
  const add = dialog.getByTestId("payment-add-button");
  const confirm = dialog.getByTestId("payment-confirm-button");
  await dialog.getByRole("button", { name: /^R\$\s*20,00$/ }).click();
  await expect(confirm).toBeDisabled();
  if (side === "p6428") {
    await expect(dialog.getByTestId("payment-entry-change")).toContainText("10,00");
  }
  await expect(confirm).toBeInViewport({ ratio: 1 });
  await dialog.screenshot({ path: info.outputPath("dinheiro.png"), animations: "disabled" });

  await dialog.getByTestId("payment-method-pix").click();
  await dialog.getByRole("button", { name: /Usar saldo/ }).click();
  const reference = dialog.getByLabel("ID da transação PIX");
  const receipt = dialog.getByRole("checkbox", { name: /Confirmei/ });
  if (side === "p6428") await expect(receipt).toBeDisabled();
  await reference.fill("PIX-FICTICIO-P6428");
  await receipt.check();
  await expect(add).toBeEnabled();
  await reference.fill("PIX-FICTICIO-P6428-EDITADO");
  await expect(receipt).not.toBeChecked();
  await expect(add).toBeDisabled();
  await receipt.check();
  await expect(confirm).toBeInViewport({ ratio: 1 });
  await dialog.screenshot({ path: info.outputPath("pix.png"), animations: "disabled" });
  await add.click();
  await expect(confirm).toBeEnabled();
});
