import { ApiError } from "./api";
import { errMsg } from "./format";

export class PrintSetupError extends Error {}

export function printError(error: unknown): string {
  if (error instanceof PrintSetupError) return error.message;
  if (error instanceof ApiError) return errMsg(error);
  if (error instanceof TypeError) return "Não foi possível concluir a comunicação com a API de impressão. Confira o pedido antes de tentar novamente.";
  return "Resultado da impressão incerto. Confira o papel e a fila do Windows antes de tentar novamente.";
}
