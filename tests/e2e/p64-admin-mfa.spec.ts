import { expect, test } from "@playwright/test";
import { authenticatorCode, confirmFictitiousEnrollment, resetFictitiousAdmin, submitFictitiousPassword } from "./fictitious-mfa";

test("enrolls, challenges, recovers and replaces the administrative authenticator", async ({ page, baseURL }) => {
  test.setTimeout(90_000);
  resetFictitiousAdmin();
  const direct = (path: string) => page.request.get("/api" + path);
  const login = async () => {
    await page.goto("/login");
    await submitFictitiousPassword(page, "p40admin");
  };
  const logout = async () => {
    const response = await page.request.post("/api/auth/logout", { headers: { Origin: new URL(baseURL!).origin } });
    expect(response.ok()).toBe(true);
  };

  await login();
  await expect(page.getByRole("img", { name: "QR Code do autenticador" })).toBeVisible();
  expect((await direct("/employees")).status()).toBe(401);
  const counter = Math.floor(Date.now() / 30_000);
  const { secret, recovery } = await confirmFictitiousEnrollment(page);
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  await page.goto("/config?tab=seguranca");
  await expect(page.getByRole("heading", { name: "Segurança da Informação" })).toBeVisible();
  await expect(page.getByText(/Recuperação por e-mail pendente/)).toBeVisible();

  await logout();
  await login();
  await expect(page.getByRole("heading", { name: "Confirmar acesso administrativo" })).toBeVisible();
  expect((await direct("/employees")).status()).toBe(401);
  await page.getByLabel("Código do autenticador", { exact: true }).fill(authenticatorCode(secret, counter));
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("já utilizado");
  await page.getByRole("button", { name: "Usar código de recuperação" }).click();
  await page.getByLabel("Código de recuperação", { exact: true }).fill(recovery);
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  expect((await direct("/employees")).status()).toBe(401);
  const replacement = await confirmFictitiousEnrollment(page);
  expect(replacement.secret).not.toBe(secret);

  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  await page.goto("/config?tab=seguranca");
  await page.getByRole("button", { name: "Trocar autenticador" }).click();
  await page.getByRole("button", { name: "Revogar sessões e trocar" }).click();
  await expect(page.getByLabel("Usuário", { exact: true })).toBeVisible();
  expect((await direct("/employees")).status()).toBe(401);
  await submitFictitiousPassword(page, "p40admin");
  await confirmFictitiousEnrollment(page);
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
});
