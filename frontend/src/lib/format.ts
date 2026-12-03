import { ApiError } from "./api";
import type { OrderItem, PayMethod, Role, Source } from "./types";

const brlFmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const brl = (v: number) => brlFmt.format(v || 0);
const saleQuantityFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
const kilogramFormat = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 4 });

export function formatSaleQuantity(quantity: number, unit: OrderItem["sale_unit"] = "un"): string {
  const formatter = unit === "kg" ? kilogramFormat : saleQuantityFormat;
  return `${formatter.format(quantity)} ${unit === "un" ? "un." : unit}`;
}
export function saleSubtotalCents(lines: readonly { qty: number; unitPrice: number }[]): number {
  const scaledCents = lines.reduce((sum, { qty, unitPrice }) => {
    const quantity = BigInt(Math.round(qty * 10_000));
    const cents = BigInt(Math.round(unitPrice * 100));
    return sum + quantity * cents;
  }, 0n);
  return Number((scaledCents + 5_000n) / 10_000n);
}

export const fmtDateTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";
export const fmtTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—";
export const minutesSince = (iso: string | null, now = Date.now()) =>
  iso ? Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000)) : 0;

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Gerente (Admin)",
  caixa: "Operador de Caixa",
  garcom: "Garçom / Salão",
  cozinha: "Cozinha / KDS",
};
export const PAY_LABEL: Record<string, string> = {
  dinheiro: "Dinheiro",
  credito: "Crédito",
  debito: "Débito",
  pix: "PIX",
  voucher: "Vale-Refeição",
  fiado: "Fiado",
  online: "Online (App)",
};
export const SOURCE_LABEL: Record<Source, string> = {
  pdv: "Balcão",
  mesa: "Mesa",
  cardapio: "QR Mesa",
  ifood: "iFood",
  "99food": "99Food",
  keeta: "Keeta",
  site: "Site Próprio",
};
export const SOURCE_COLOR: Record<Source, string> = {
  pdv: "#94A3B8",
  mesa: "#FBBF24",
  cardapio: "#38BDF8",
  ifood: "#EA1D2C",
  "99food": "#F97316",
  keeta: "#FFCC00",
  site: "#10B981",
};

export function errMsg(e: unknown): string {
  if (e instanceof ApiError) {
    const b = e.body as { detail?: unknown } | null;
    if (typeof b?.detail === "string") return b.detail;
    if (b?.detail && typeof b.detail === "object" && "message" in b.detail &&
        typeof b.detail.message === "string") return b.detail.message;
    if (Array.isArray(b?.detail)) return "Dados inválidos. Verifique os campos.";
    return `Erro ${e.status}`;
  }
  return "Sem conexão com o servidor";
}

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const kindLabel = (kind: "mesa" | "comanda") => (kind === "comanda" ? "Comanda" : "Mesa");
export const tableLabel = (t: { kind: "mesa" | "comanda"; number: number; name: string }) =>
  `${kindLabel(t.kind)} ${t.number}${t.name ? ` · ${t.name}` : ""}`;

export const BRAND_LABEL: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", elo: "Elo" };
// "credito:visa" | {method, brand} -> "Crédito · Visa"
/** Custom payment methods register their names here (see usePayMethods). */
export const registerPayLabels = (m: { key: string; name: string }[]) => { for (const x of m) PAY_LABEL[x.key] = x.name; };
export const payLabel = (method: string, brand?: string | null) => {
  const [m, b] = method.includes(":") ? method.split(":") : [method, brand ?? ""];
  return `${PAY_LABEL[m as PayMethod] ?? m}${b ? ` · ${BRAND_LABEL[b] ?? b}` : ""}`;
};
export const canCancel = (me?: { role: Role; can_cancel?: boolean } | null) => !!me && (me.role === "admin" || !!me.can_cancel);
