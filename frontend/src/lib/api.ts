import { desktop, kv } from "./desktop";

// Typed fetch layer over the FastAPI backend. Base is the relative "/api" prefix so the
// same code works in dev (Vite proxies /api → :8001) and behind a single origin in prod.
const BASE = "/api";

// Fields are declared, not constructor parameter properties: tsconfig sets
// erasableSyntaxOnly, which rejects `constructor(readonly status: number)`.
export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(status: number, body: unknown) {
    super(`request failed with ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

type JsonBody = unknown;

async function request<T>(method: string, path: string, body?: JsonBody, signal?: AbortSignal, reference?: string): Promise<T> {
  // Auth rides the httpOnly session cookie automatically — never add auth headers here.
  const res = await fetch(`${BASE}${path}`, {
    method,
    signal,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(reference ? { "Idempotency-Key": reference } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  // FastAPI reports request-validation failures as 422 with a {detail: [...]} body.
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new ApiError(res.status, errBody);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

// The response type is yours to declare: nothing infers across the Python boundary, so a
// TS interface here mirrors the endpoint's Pydantic model by hand — keep the two in sync.
export const apiGet = <T>(path: string, signal?: AbortSignal) => request<T>("GET", path, undefined, signal);
const receiptedPosts = [
  /^\/cash\/(open|movement|close)$/,
  /^\/stock\/moves$/,
  /^\/production\/batches$/,
  /^\/inventory\/(counts|lots\/count)$/,
  /^\/customers\/[^/]+\/(receive|debts(?:\/[^/]+\/reverse)?)$/,
  /^\/tables\/[^/]+\/(open|release|cancel|transfer|merge|selected-items|pay|partial-bill\/pay|items\/[^/]+\/cancel)$/,
  /^\/tables\/[^/]+\/bill-division$/,
  /^\/orders\/[^/]+\/bill-division\/(release|cancel|[^/]+\/(pay|payments\/[^/]+\/refund))$/,
  /^\/orders\/[^/]+\/(cancel|items\/[^/]+\/refund)$/,
  /^\/bills(?:\/[^/]+\/(pay|reopen|cancel))?$/,
];

function stableBody(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableBody);
  if (value === null || typeof value !== "object") return value;
  const entries = Object.entries(value).filter(([name]) => name !== "manager_pin" && name !== "client_ref");
  entries.sort(([left], [right]) => left.localeCompare(right));
  return Object.fromEntries(entries.map(([name, item]) => [name, stableBody(item)]));
}

function clearOperation(key: string) {
  if (desktop()) kv.set(key, "");
  else localStorage.removeItem(key);
}

function requiresExternalReview(path: string, body: JsonBody): boolean {
  const input = body as {method?: string; payment_method?: string; payments?: {method: string}[];
    payment?: { payments?: {method: string}[] }} | null;
  if (path.endsWith("/receive")) return input?.method !== "dinheiro";
  if (path.endsWith("/pay")) {
    if (path.startsWith("/bills/")) return input?.payment_method !== "dinheiro";
    const payments = input?.payment?.payments ?? input?.payments;
    return !payments?.length || payments.some(payment => payment.method !== "dinheiro");
  }
  return /\/(refund|cancel|reverse)$/.test(path);
}

async function receiptedPost<T>(path: string, body: JsonBody, signal?: AbortSignal): Promise<T> {
  const context = await request<{
    epoch: string | null; server_id: string; establishment_id: string; operator_id: string;
  }>("GET", "/smart-sync/operations/epoch", undefined, signal);
  const financialTarget = /\/(pay|receive|refund|cancel|reverse)$/.test(path);
  const identity = [context.server_id, context.establishment_id, context.operator_id, path];
  // An unsettled financial action also blocks a changed payment amount for the same target.
  const intent = JSON.stringify(financialTarget ? identity : [...identity, stableBody(body)]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(intent));
  const key = "apollo-operation:" + Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const execute = async () => {
    const pending = kv.get(key) || null;
    const reference = pending ?? (context.epoch ? context.epoch + "_" : "") + crypto.randomUUID();
    if (pending) {
      const receipt = await request<{ state: "confirmed" | "absent" }>(
        "POST", "/smart-sync/operations/lookup", { reference }, signal,
      );
      if (receipt.state !== "absent" && receipt.state !== "confirmed") {
        throw new ApiError(503, { detail: "O servidor não confirmou o estado da operação." });
      }
      if (receipt.state === "absent" && requiresExternalReview(path, body)) {
        await request("POST", "/smart-sync/reviews", {
          reference, kind: "operation", reason: "unknown",
        }, signal);
        throw new ApiError(409, { detail: "Resultado incerto. Solicitação registrada na central de conciliação." });
      }
    } else {
      // Persist before transmission so a reload can recover a lost confirmation.
      kv.set(key, reference);
      if (kv.get(key) !== reference) throw new ApiError(409, { detail: "Não foi possível preservar a referência no dispositivo." });
    }
    try {
      const result = await request<T>("POST", path, body, signal, reference);
      clearOperation(key);
      return result;
    } catch (error) {
      if (!pending && error instanceof ApiError && error.status >= 400 && error.status < 500
          && ![408, 429].includes(error.status)) {
        clearOperation(key);
      }
      throw error;
    }
  };
  return navigator.locks ? navigator.locks.request(key, execute) : execute();
}

export const apiPost = <T>(path: string, body?: JsonBody, signal?: AbortSignal) =>
  receiptedPosts.some((pattern) => pattern.test(path))
    ? receiptedPost<T>(path, body ?? null, signal)
    : request<T>("POST", path, body ?? null, signal);
export const apiPut = <T>(path: string, body?: JsonBody) => request<T>("PUT", path, body ?? null);
export const apiPatch = <T>(path: string, body?: JsonBody) =>
  request<T>("PATCH", path, body ?? null);
export const apiDelete = <T>(path: string) => request<T>("DELETE", path);
