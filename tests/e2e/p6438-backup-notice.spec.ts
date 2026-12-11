import { expect, test } from "@playwright/test";
import { signInFixture } from "./fictitious-mfa";

test("avisa sobre a saúde do backup externo independentemente do destino complementar", async ({ page }) => {
  const current = new Date().toISOString();
  const old = new Date(Date.now() - 16 * 60_000).toISOString();
  let state = { configured: true, status: "verified", latest: { status: "verified", at: current } };
  await page.route("**/api/backups/cloud", (route) => route.fulfill({ json: state }));
  await page.route("**/api/settings/backup-destination", (route) => route.fulfill({ json: { destination: null } }));

  await page.goto("/login");
  await signInFixture(page);
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  const notice = page.getByTestId("backup-setup-required");
  await expect(notice).toHaveCount(0);

  state = { configured: true, status: "running", latest: { status: "verified", at: old } };
  await page.reload();
  await expect(notice).toContainText("Backup externo requer atenção");

  state = { configured: false, status: "unconfigured", latest: { status: "verified", at: old } };
  await page.reload();
  await expect(notice).toContainText("escolha backup no Google Drive ou no PC");
});
