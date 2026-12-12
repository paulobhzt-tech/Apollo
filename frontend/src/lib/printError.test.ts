import { expect, it } from "vitest";
import { ApiError } from "./api";
import { printError, PrintSetupError } from "./printError";

it("preserva o motivo local sem atribuir a falha à rede", () => {
  const message = "Cadastre uma impressora ativa para Bar";
  expect(printError(new PrintSetupError(message))).toBe(message);
});
it("distingue API, transporte e falha do driver", () => {
  expect(printError(new ApiError(409, {detail: "Tentativa anterior"}))).toBe("Tentativa anterior");
  expect(printError(new TypeError("Failed to fetch"))).toContain("API de impressão");
  expect(printError(new Error("driver"))).toContain("papel");
});
