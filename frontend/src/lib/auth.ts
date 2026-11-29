import { useQuery, type QueryFunctionContext } from "@tanstack/react-query";
import { setQueueContext, type QueueContext } from "./offline";
import { lockOfflineTables } from "./offline-table-vault";
import { ApiError, apiGet } from "./api";
import { withRequestTimeout } from "./request-timeout";
import { isDesktop, kv } from "./desktop";
import type { Employee, Role } from "./types";

const ME_KEY = "pdv_last_operator";
export async function bindOperatorQueue(operator: Employee, sessionSignal?: AbortSignal) {
  sessionSignal?.throwIfAborted();
  setQueueContext(null);
  try {
    await withRequestTimeout(async (signal) => {
      const context = await apiGet<QueueContext>("/auth/sync-context", signal);
      if (!signal.aborted && context.operator_id === operator.id) setQueueContext(context, Boolean(operator.work_access));
    }, 5000, sessionSignal);
  } catch {
    // Older servers still work online. Their queues remain unbound.
  }
  sessionSignal?.throwIfAborted();
  if (isDesktop()) {
    try { kv.set(ME_KEY, JSON.stringify(operator)); }
    catch { /* A local write failure does not invalidate the online session. */ }
  }
}

async function fetchMe({ signal }: QueryFunctionContext): Promise<Employee> {
  try {
    const me = await apiGet<Employee>("/auth/me", signal);
    await bindOperatorQueue(me, signal);
    return me;
  } catch (e) {
    if (!signal.aborted) {
      setQueueContext(null);
      if (e instanceof ApiError && [401, 403].includes(e.status)) lockOfflineTables();
    }
    // Do not grant access just because this computer remembers an operator.
    // An offline PIN verification flow is required before allowing offline access.
    throw e;
  }
}

export function useMe(enabled = true) {
  return useQuery({
    queryKey: ["me"],
    queryFn: fetchMe,
    enabled,
    retry: false,
    staleTime: 60_000,
  });
}

export interface NavItem { to: string; label: string; icon: string; roles: Role[]; group: "Operação" | "Financeiro" | "Cadastros" | "Relatórios" | "Sistema" }

// Admin sees everything; the other roles get only their operational screens.
export const NAV: NavItem[] = [
  { to: "/", label: "Painel", icon: "LayoutDashboard", roles: ["admin", "caixa"], group: "Operação" },
  { to: "/admin-mobile", label: "Administrador Mobile", icon: "Smartphone", roles: ["admin"], group: "Operação" },
  { to: "/apollo-ia", label: "Apollo IA", icon: "Bot", roles: ["admin", "caixa"], group: "Operação" },
  { to: "/pdv", label: "PDV / Caixa", icon: "ShoppingCart", roles: ["admin", "caixa"], group: "Operação" },
  { to: "/mesas", label: "Mesas & Comandas", icon: "Armchair", roles: ["admin", "caixa", "garcom"], group: "Operação" },
  { to: "/comanda-mobile", label: "Comanda Mobile", icon: "Smartphone", roles: ["admin", "caixa", "garcom"], group: "Operação" },
  { to: "/cozinha", label: "Cozinha (KDS)", icon: "ChefHat", roles: ["admin", "caixa", "garcom", "cozinha"], group: "Operação" },
  { to: "/impressao", label: "Central de Impressão", icon: "Printer", roles: ["admin", "caixa", "cozinha", "garcom"], group: "Operação" },
  { to: "/delivery", label: "Delivery", icon: "Bike", roles: ["admin", "caixa"], group: "Operação" },
  { to: "/caixa", label: "Controle de Caixa", icon: "Wallet", roles: ["admin", "caixa"], group: "Financeiro" },
  { to: "/fornecedores", label: "Fornecedores", icon: "Contact", roles: ["admin", "caixa"], group: "Financeiro" },
  { to: "/contas-pagar", label: "Contas a Pagar", icon: "ArrowUpCircle", roles: ["admin", "caixa"], group: "Financeiro" },
  { to: "/contas-receber", label: "Contas a Receber", icon: "ArrowDownCircle", roles: ["admin", "caixa"], group: "Financeiro" },
  { to: "/categorias-contas", label: "Categorias de Contas", icon: "Tags", roles: ["admin"], group: "Financeiro" },
  { to: "/formas-pagamento", label: "Formas de Pagamento", icon: "CreditCard", roles: ["admin"], group: "Financeiro" },
  { to: "/musica-ao-vivo", label: "Música ao Vivo", icon: "Music", roles: ["admin"], group: "Cadastros" },
  { to: "/financeiro", label: "DRE & Despesas", icon: "LineChart", roles: ["admin"], group: "Relatórios" },
  { to: "/vendas", label: "Histórico de Vendas", icon: "History", roles: ["admin", "caixa"], group: "Relatórios" },
  { to: "/fiado", label: "Conta Fiado", icon: "HandCoins", roles: ["admin", "caixa"], group: "Financeiro" },
  { to: "/notas", label: "Notas Fiscais", icon: "Receipt", roles: ["admin", "caixa"], group: "Financeiro" },
  { to: "/produtos", label: "Cadastro de Produtos", icon: "UtensilsCrossed", roles: ["admin"], group: "Cadastros" },
  { to: "/estoque", label: "Estoque & Insumos", icon: "Boxes", roles: ["admin", "caixa", "cozinha"], group: "Cadastros" },
  { to: "/clientes", label: "Clientes", icon: "Contact", roles: ["admin", "caixa"], group: "Cadastros" },
  { to: "/funcionarios", label: "Funcionários", icon: "Users", roles: ["admin"], group: "Cadastros" },
  { to: "/qrcodes", label: "QR Codes & Site", icon: "QrCode", roles: ["admin", "caixa", "garcom"], group: "Cadastros" },
  { to: "/auditoria", label: "Auditoria", icon: "History", roles: ["admin"], group: "Sistema" },
  { to: "/config", label: "Configurações", icon: "Settings", roles: ["admin"], group: "Sistema" },
];

export const homeFor = (role: Role) =>
  role === "garcom" ? "/comanda-mobile" : role === "cozinha" ? "/cozinha" : role === "caixa" ? "/pdv" : "/";
