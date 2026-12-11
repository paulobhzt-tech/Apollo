import { expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import path from "node:path";

export const fixturePassword = "P40-Fictitious-Password!";

export function authenticatorCode(secret: string, counter = Math.floor(Date.now() / 30_000)): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let value = 0;
  let bits = 0;
  const key: number[] = [];
  for (const character of secret) {
    value = (value << 5) | alphabet.indexOf(character);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      key.push((value >> bits) & 0xff);
    }
  }
  const token = Buffer.alloc(8);
  token.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", Buffer.from(key)).update(token).digest();
  const offset = digest[digest.length - 1] & 0xf;
  return ((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).toString().padStart(6, "0");
}

export function resetFictitiousAdmin() {
  const container = process.env.APOLLO_QA_FIXTURE_CONTAINER;
  if (container) {
    if (!/^apollo-autoqa-[0-9a-f]{10}-app$/.test(container)) throw new Error("Contêiner de fixture inválido");
    execFileSync("docker", ["exec", "-e", "APOLLO_QA_FIXTURE_CONTAINER=" + container, container, "python", "/app/backend/scripts/reset-fictitious-mfa.py"]);
    return;
  }
  const fixture = path.resolve(__dirname, "../../backend/scripts/reset-fictitious-mfa.py");
  execFileSync(process.env.APOLLO_TEST_PYTHON || "python", [fixture]);
}

export async function submitFictitiousPassword(page: Page, username: string) {
  await page.getByLabel("Usuário", { exact: true }).fill(username);
  await page.getByLabel("Senha", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

export async function confirmFictitiousEnrollment(page: Page) {
  const secretField = page.getByTestId("mfa-enrollment-secret");
  await expect(secretField).toBeVisible();
  const secret = (await secretField.textContent())!;
  await page.getByLabel("Código do autenticador", { exact: true }).fill(authenticatorCode(secret));
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  const codes = page.getByRole("region", { name: "Códigos de recuperação" }).getByRole("listitem");
  await expect(codes).toHaveCount(10);
  const recovery = (await codes.first().textContent())!;
  await page.getByRole("button", { name: "Concluir acesso" }).click();
  return { secret, recovery };
}

export async function signInFixture(page: Page, username = "p40admin") {
  const usesMfa = username === "p40admin" && Boolean(process.env.APOLLO_MFA_KEY || process.env.APOLLO_QA_FIXTURE_CONTAINER);
  if (usesMfa) resetFictitiousAdmin();
  await submitFictitiousPassword(page, username);
  if (usesMfa) await confirmFictitiousEnrollment(page);
}
