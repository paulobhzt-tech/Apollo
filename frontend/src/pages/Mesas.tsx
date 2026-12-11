import SaleQuantityInput from "@/components/SaleQuantityInput";
import { type SetStateAction, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRightLeft, Bell, ChevronDown, ChevronUp, Clock, Ellipsis, Maximize, Minimize, Minus, Pencil, Plus, Printer, QrCode, Receipt, RefreshCw, Search, Send, Trash2, Users } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import AppShell, { PageHeader } from "@/components/AppShell";
import { DisplayMenu } from "@/components/DisplayPreferences";
import ProductGrid from "@/components/ProductGrid";
import OptionsDialog, { type Picked } from "@/components/OptionsDialog";
import PaymentDialog from "@/components/PaymentDialog";
import BillSettlementDialog from "@/components/BillSettlementDialog";
import BillAllocationPreview from "@/components/BillAllocationPreview";
import InvoiceDialog from "@/components/InvoiceDialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiError, apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { withRequestTimeout } from "@/lib/request-timeout";
import { isOffline, onlineMutation, onlineOperation, UncertainOperationError, useOffline } from "@/lib/offline";
import { clearTableSubmission, pauseAutomaticTableSubmission, readTableSubmission, reserveTableSubmission, tableSubmissionKey, type TableSubmission } from "@/lib/table-submission";
import { brl, canCancel, errMsg, fmtTime, formatSaleQuantity, kindLabel, minutesSince, tableLabel, uid } from "@/lib/format";
import { useOperatorDraft } from "@/lib/operator-draft";
import { queryClient } from "@/lib/queryClient";
import type { Category, ChosenOption, Invoice, KitchenTicket, OkOut, Order, OrderItem, PayIn, PrintAttempt, Product, SaleResult, Table, TableIn } from "@/lib/types";
import { envName, useEnvironments } from "@/lib/environments";
import { printStatusLabel } from "@/lib/printTicket";
import { cn } from "@/lib/utils";
import { groupItems } from "@/lib/group";
import PreBillDialog from "@/components/PreBillDialog";
import RemoveItemDialog, { type RemoveRequest } from "@/components/RemoveItemDialog";
import { type GroupedItem } from "@/lib/group";
import { getReceiptPref, printSimpleReceipt } from "@/lib/receipt";

interface TablePrintStatus {
  ticket_id: string;
  station: string;
  created_at: string;
  printed: boolean;
  attempt: PrintAttempt | null;
  item_ids?: string[];
}

function useTablePrintStatus(tableId: string, orderId?: string | null) {
  return useQuery({
    queryKey: ["table-print-status", tableId, orderId],
    queryFn: () => apiGet<TablePrintStatus[]>(`/tables/${tableId}/print-status?order_id=${encodeURIComponent(orderId ?? "")}`),
    enabled: !!orderId,
    refetchInterval: 8000,
  });
}

function TablePrintStatusList({ status }: { status: ReturnType<typeof useTablePrintStatus> }) {
  const environments = useEnvironments();
  return (
    <details className="mt-3 rounded-md border border-border p-3 text-sm">
      <summary className="cursor-pointer font-medium">Status da impressão por setor</summary>
        <div className="mt-2">
          {status.isPending && <p role="status">Consultando impressão…</p>}
          {status.isError && <p role="status">Não foi possível atualizar a impressão. Confira a conexão.</p>}
          {status.isSuccess && !status.data.length && <p>Sem tickets de produção para impressão.</p>}
          {!!status.data?.length && (
            <ul className="space-y-2" data-testid="table-print-status">
              {status.data.map((entry) => (
                <li className="flex flex-wrap items-center gap-x-2" key={`${entry.ticket_id}:${entry.station}`}>
                  <Printer className="size-4" aria-hidden="true" />
                  <span>{envName(environments.data, entry.station)}</span>
                  <span className="text-muted-foreground">{fmtTime(entry.created_at)} · {printStatusLabel(entry.attempt, entry.printed)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
    </details>
  );
}

type Kind = Table["kind"];

const STATUS: Record<Table["status"], { label: string; cls: string; dot: string }> = {
  livre: { label: "Livre", cls: "border-emerald-400/25 bg-emerald-400/5", dot: "bg-emerald-400" },
  ocupada: { label: "Ocupada", cls: "border-amber-400/40 bg-amber-400/8", dot: "bg-amber-400" },
  conta: { label: "Conta pedida", cls: "border-cyan-400/40 bg-cyan-400/8", dot: "bg-cyan-400" },
  reservada: { label: "Reservada", cls: "border-violet-400/40 bg-violet-400/8", dot: "bg-violet-400" },
};

const invalidateTables = () => {
  void queryClient.invalidateQueries({ queryKey: ["tables"] });
  void queryClient.invalidateQueries({ queryKey: ["table-order"] });
  void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
};

export default function Mesas() {
  const { data: me } = useMe();
  const setupMode = useQuery({
    queryKey: ["table-setup-mode"],
    queryFn: ({ signal }) => withRequestTimeout(async (requestSignal) => {
      const response = await fetch("/__gestao/operacao-bloqueada.json", { signal: requestSignal, cache: "no-store" });
      // Legacy operational hosts expose no marker (404 or SPA fallback).
      if (response.status === 404) return null;
      if (!response.ok) throw new Error("Não foi possível confirmar o modo de operação.");
      if (!response.headers.get("content-type")?.includes("application/json")) {
        if (response.headers.get("content-type")?.includes("text/html")) return null;
        throw new Error("Resposta inválida ao consultar o modo de operação.");
      }
      const value = await response.json() as { code?: unknown; detail?: unknown };
      if (value?.code === "GESTAO_CONFIGURACAO" && typeof value.detail === "string" && value.detail.trim()) return value.detail;
      throw new Error("Modo de operação não reconhecido.");
    }, 2000, signal),
    networkMode: "always",
    retry: false,
  });
  const { offline, context } = useOffline();
  const workspaceLocked = setupMode.isPending || Boolean(setupMode.data) ||
    (setupMode.isError && !(offline && context && setupMode.data === null));
  const { pathname, search } = useLocation();
  const mobileMode = pathname === "/comanda-mobile";
  const queueView = mobileMode && new URLSearchParams(search).get("fila") === "1";
  const [showTableTotals, setShowTableTotals] = useState(true);
  const [compactTiles, setCompactTiles] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  const tables = useQuery({ queryKey: ["tables"], queryFn: ({ signal }) => apiGet<Table[]>("/tables", signal), refetchInterval: 8000, refetchOnWindowFocus: "always" });
  const splitAlerts = useQuery({
    queryKey: ["pending-split-requests"],
    queryFn: () => apiGet<{ table_id: string; number: number; kind: string; subtotal: number }[]>("/tables/split-requests/pending"),
    enabled: me?.role === "admin" || me?.role === "caixa",
    refetchInterval: 8000,
  });
  const pendingSplits = splitAlerts.data ?? [];
  const [showReady, setShowReady] = useState(true);
  const readyTickets = useQuery({ queryKey: ["waiter-ready-tickets"], queryFn: ({ signal }) => apiGet<KitchenTicket[]>("/kds/tickets", signal), refetchInterval: 5000 });
  const [selId, setSelId] = useState<string | null>(null);
  const [drafts, setDrafts] = useOperatorDraft<Record<string, Pending[]>>(`apollo-table-drafts:${me?.id}`, {});
  useEffect(() => {
    if (!Object.keys(drafts).length) return;
    window.addEventListener("beforeunload", guardWorkspaceUnload);
    return () => window.removeEventListener("beforeunload", guardWorkspaceUnload);
  }, [drafts]);
  const [mobileSearch, setMobileSearch] = useState("");
  const [desktopSearch, setDesktopSearch] = useState(() => new URLSearchParams(search).get("numero") ?? "");
  const [desktopView, setDesktopView] = useState<"grade" | "lista">(() =>
    new URLSearchParams(search).has("numero") ? "lista" : "grade");
  const [desktopStatus, setDesktopStatus] = useState<"todas" | "prontas" | Table["status"]>("todas");
  const [desktopSort, setDesktopSort] = useState<"numero" | "tempo" | "valor">("numero");
  const [mobileFilter, setMobileFilter] = useState<"todas" | "minhas" | "ocupadas" | "livres" | "prontas">(queueView ? "ocupadas" : "todas");
  useEffect(() => { setMobileFilter(queueView ? "ocupadas" : "todas"); }, [queueView]);
  const [kind, setKind] = useState<Kind>(() => new URLSearchParams(search).get("tipo") === "comanda" ? "comanda" : "mesa");
  const [mobileSection, setMobileSection] = useState<"mesa" | "comanda" | "fechar">("mesa");
  const [creating, setCreating] = useState(false);
  const all = tables.data ?? [];
  const openTables = new Map(all.filter((table) => table.order_id).map((table) => [table.order_id, table]));
  const ready = (readyTickets.data ?? []).flatMap((ticket) => {
    const table = openTables.get(ticket.order_id);
    return ticket.status === "pronto" && table ? [{ ticket, table }] : [];
  });
  const readyTableIds = new Set(ready.map(({ table }) => table.id));
  const myReady = ready.filter(({ table }) => table.waiter_id === me?.id);
  const list = all.filter((t) => {
    if (t.kind !== kind && !(mobileMode && mobileSection === "fechar")) return false;
    if (mobileMode && mobileSection === "fechar" && t.status !== "ocupada" && t.status !== "conta") return false;
    if (!mobileMode) {
      const term = desktopSearch.trim().toLocaleLowerCase("pt-BR");
      if (desktopStatus === "prontas" && !readyTableIds.has(t.id)) return false;
      if (desktopStatus !== "todas" && desktopStatus !== "prontas" && t.status !== desktopStatus) return false;
      return !term || [String(t.number), t.name ?? "", t.customer_name ?? ""].some((v) => v.toLocaleLowerCase("pt-BR").includes(term));
    }
    const term = mobileSearch.trim().toLocaleLowerCase("pt-BR");
    if (term && ![String(t.number), t.name ?? "", t.customer_name ?? ""].some((v) => v.toLocaleLowerCase("pt-BR").includes(term))) return false;
    if (mobileFilter === "minhas" && t.waiter_id !== me?.id) return false;
    if (mobileFilter === "ocupadas" && t.status !== "ocupada" && t.status !== "conta") return false;
    if (mobileFilter === "livres" && t.status !== "livre") return false;
    if (mobileFilter === "prontas" && !readyTableIds.has(t.id)) return false;
    return true;
  });
  const sortedList = [...list].sort((a, b) => desktopSort === "valor" ? (b.total ?? 0) - (a.total ?? 0) || a.number - b.number : desktopSort === "tempo" ? (b.opened_at ? minutesSince(b.opened_at, clock) : 0) - (a.opened_at ? minutesSince(a.opened_at, clock) : 0) || a.number - b.number : a.number - b.number);
  const sel = workspaceLocked ? null : tables.data?.find((t) => t.id === selId) ?? null;
  const keyForDraft = (table: Table) => table.order_id ? JSON.stringify([me?.id, table.id, table.order_id]) : null;
  const draftKey = sel ? keyForDraft(sel) : null;
  const storeDraft = (update: SetStateAction<Pending[]>) => {
    if (!draftKey) return;
    setDrafts((previous) => {
      const items = typeof update === "function" ? update(previous[draftKey] ?? []) : update;
      if (items.length) return { ...previous, [draftKey]: items };
      if (!previous[draftKey]) return previous;
      const next = { ...previous };
      delete next[draftKey];
      return next;
    });
  };
  const counts = list.reduce<Record<string, number>>((a, t) => ({ ...a, [t.status]: (a[t.status] ?? 0) + 1 }), {});
  const canCreate = me?.role === "admin" || me?.role === "caixa";

  return (
    <AppShell roles={["caixa", "garcom"]}>
      <PageHeader title={queueView ? "Fila de Atendimento" : mobileMode ? "Comanda Mobile" : "Mesas & Comandas"} actions={
        <>
          {mobileMode ? <nav aria-label="Atendimento do garçom" className="grid w-full grid-cols-3 gap-1 rounded-xl border border-border p-1" data-testid="waiter-mobile-navigation">
            {([["mesa", "Mesas"], ["comanda", "Comandas"], ["fechar", "Fechar conta"]] as const).map(([section, label]) => <button key={section} type="button" aria-current={mobileSection === section ? "page" : undefined} className={cn("min-h-12 rounded-lg px-2 text-sm font-semibold", mobileSection === section ? "bg-primary text-white" : "bg-muted text-foreground")} onClick={() => { setMobileSection(section); setKind(section === "comanda" ? "comanda" : "mesa"); setMobileFilter("todas"); setMobileSearch(""); }} data-testid={`waiter-tab-${section}`}>{label}</button>)}
          </nav> : <div className="flex gap-1 rounded-xl border border-white/8 p-1">
            {(["mesa", "comanda"] as const).map((k) => <button key={k} type="button" onClick={() => setKind(k)} data-testid={`kind-tab-${k}`} className={cn("rounded-lg px-4 py-1.5 text-sm", kind === k ? "bg-primary text-white" : "text-zinc-400 hover:text-white")}>{k === "mesa" ? "Mesas" : "Comandas"} ({all.filter((t) => t.kind === k).length})</button>)}
          </div>}
          {!workspaceLocked && <Link to="/mesas-offline" className="rounded border px-3 py-2">Mesas offline</Link>}
          {canCreate && (!mobileMode || mobileSection !== "fechar") && (
            <Button onClick={() => setCreating(true)} data-testid="new-table-open-button"><Plus className="size-4" /> Nova {kind === "mesa" ? "mesa" : "comanda"}</Button>
          )}
        </>
      } />
      {setupMode.data && <p role="status" className="mb-4 rounded border border-border bg-panel p-3 text-sm">
        {setupMode.data}
      </p>}
      {setupMode.isError && workspaceLocked && !setupMode.data && <div role="alert" className="mb-4 rounded border border-border bg-panel p-3 text-sm">
        Não foi possível confirmar o modo de operação. Atendimento indisponível até nova consulta.
        <Button size="sm" variant="outline" className="ml-2" onClick={() => void setupMode.refetch()}>Consultar novamente</Button>
      </div>}
      {pendingSplits.length > 0 && (
        <div role="status" className="mb-4 rounded-xl border border-amber-400/40 bg-amber-400/10 p-4" data-testid="pending-qr-splits">
          <p className="font-semibold text-amber-200">Divisões de conta aguardando o caixa ({pendingSplits.length})</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {pendingSplits.map(request => <Button key={request.table_id} variant="outline" size="sm"
              disabled={workspaceLocked} onClick={() => { setKind(request.kind === "comanda" ? "comanda" : "mesa"); setSelId(request.table_id); }}>
              {request.kind === "comanda" ? "Comanda" : "Mesa"} {request.number} · {brl(request.subtotal)}
            </Button>)}
          </div>
          <p className="mt-2 text-xs text-zinc-400">Abra a mesa e selecione “Dividir conta por itens” para conferir a solicitação.</p>
        </div>
      )}
      {mobileMode && mobileSection === "fechar" && <p role="status" className="mb-3 rounded-xl border border-border bg-muted p-3 text-sm" data-testid="waiter-close-guidance">Selecione uma mesa ou comanda para conferir a pré-conta e solicitar o fechamento. O recebimento e a baixa financeira continuam autorizados somente ao caixa.</p>}
      {mobileMode && showReady && ready.length > 0 && (
        <div role="status" className="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4" data-testid="mobile-ready-orders">
          <p className="font-semibold text-emerald-300">Pedidos prontos para entregar ({ready.length}){myReady.length > 0 && ` · ${myReady.length} de suas mesas`}</p>
          <ul className="mt-2 space-y-1">{ready.map(({ ticket, table }) => (
            <li key={ticket.id}>
              <Button variant="outline" className="h-auto min-h-11 w-full justify-start whitespace-normal text-left" disabled={workspaceLocked} onClick={() => setSelId(table.id)}>
                {tableLabel(table)} · Pedido #{ticket.order_number}
              </Button>
            </li>
          ))}</ul>
          <Link to="/cozinha" className="mt-3 inline-block text-sm font-semibold text-emerald-300 underline">Abrir monitor de preparo</Link>
        </div>
      )}
      {mobileMode && <div className="mb-4 space-y-3 rounded-2xl border border-white/10 bg-white/5 p-3" data-testid="mobile-quick-filter">
        <div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold">Atendimento rápido</p><Button size="sm" variant="outline" onClick={() => { void tables.refetch(); if (showReady) void readyTickets.refetch(); }}>Atualizar</Button></div>
        <label className="flex min-h-10 items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={showReady} onChange={(event) => setShowReady(event.target.checked)} /> Exibir avisos de pedidos prontos
        </label>
        <Input aria-label="Buscar mesa, comanda ou cliente" placeholder="Buscar número, mesa ou cliente..." value={mobileSearch} onChange={(e) => setMobileSearch(e.target.value)} data-testid="mobile-table-search" />
        <div className="flex flex-wrap gap-2">{([["todas", "Todas"], ["minhas", "Minhas mesas"], ["ocupadas", "Em atendimento"], ["livres", "Livres"], ["prontas", "Pedidos prontos"]] as const).map(([value, label]) => <Button key={value} size="sm" variant={mobileFilter === value ? "default" : "outline"} aria-pressed={mobileFilter === value} onClick={() => setMobileFilter(value)}>{label}</Button>)}</div>
      </div>}
      {!mobileMode && (
        <div className="mb-2 flex flex-wrap gap-1" data-testid="tables-summary">
          {([
            { label: "Em andamento", status: "ocupada", color: "border-emerald-500/40 text-emerald-700 dark:text-emerald-300" },
            { label: "Pedidos prontos", status: "prontas", color: "border-primary/40 text-primary" },
            { label: "Contas solicitadas", status: "conta", color: "border-amber-500/40 text-amber-700 dark:text-amber-300" },
            { label: "Livres", status: "livre", color: "border-zinc-500/40 text-muted-foreground" },
            { label: "Reservadas", status: "reservada", color: "border-violet-500/40 text-violet-700 dark:text-violet-300" },
          ] as const).map(item => (
            <button key={item.status} type="button" onClick={() => setDesktopStatus(desktopStatus === item.status ? "todas" : item.status)}
              aria-pressed={desktopStatus === item.status} className={cn("flex items-center gap-2 rounded border bg-panel px-2 py-1 text-left text-foreground transition-colors hover:bg-muted", item.color, desktopStatus === item.status && "ring-2 ring-primary")}>
              <span className="block text-xs">{item.label}</span>
              <span className="font-semibold tabular-nums">{all.filter(t => t.kind === kind && (item.status === "prontas" ? readyTableIds.has(t.id) : t.status === item.status)).length}</span>
            </button>
          ))}
        </div>
      )}
      {!mobileMode && (
        <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-border pb-2" data-testid="desktop-tables-toolbar">
          <Input aria-label="Pesquisar mesas e comandas" placeholder="Pesquisar mesa, comanda ou cliente..." value={desktopSearch}
            onChange={(e) => setDesktopSearch(e.target.value)} className="w-full max-w-sm rounded-sm bg-panel sm:w-72" />
          <label className="flex items-center gap-2 text-xs text-muted-foreground">Ordenar por
            <select aria-label="Ordenar mesas" value={desktopSort} onChange={(e) => setDesktopSort(e.target.value as typeof desktopSort)} className="rounded border border-border bg-panel px-2 py-1 text-foreground">
              <option value="numero">Número</option><option value="tempo">Maior tempo</option><option value="valor">Maior valor</option>
            </select>
          </label>
          <Button variant="outline" size="sm" onClick={() => void tables.refetch()} disabled={tables.isFetching} data-testid="refresh-tables"><RefreshCw className={cn("size-4", tables.isFetching && "animate-spin")} /> Atualizar</Button>
          <div className="flex gap-1" role="group" aria-label="Visualização dos atendimentos">
            {(["grade", "lista"] as const).map(view => (
              <Button key={view} size="sm" variant={desktopView === view ? "default" : "outline"}
                aria-pressed={desktopView === view} onClick={() => setDesktopView(view)}>{view === "grade" ? "Grade" : "Lista"}</Button>
            ))}
          </div>
          {desktopStatus !== "todas" && <Button variant="ghost" size="sm" onClick={() => setDesktopStatus("todas")}>Limpar filtro</Button>}
          <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={showTableTotals} onChange={(event) => setShowTableTotals(event.target.checked)} />
              Mostrar consumo
            </label>
            <label className="flex items-center gap-2">
              Tamanho dos cartões
              <select className="min-h-9 rounded-md border border-border bg-panel px-2 text-foreground"
                value={compactTiles ? "compacto" : "normal"} onChange={(event) => setCompactTiles(event.target.value === "compacto")}>
                <option value="normal">Padrão</option><option value="compacto">Compacto</option>
              </select>
            </label>
          </div>
        </div>
      )}
      {mobileMode && <div className="mb-4 flex flex-wrap gap-3 text-xs">
        {Object.entries(STATUS).map(([k, s]) => (
          <span key={k} className="flex items-center gap-1.5 text-zinc-400"><span className={cn("size-2 rounded-full", s.dot)} />{s.label} ({counts[k] ?? 0})</span>
        ))}
      </div>}
      {tables.isError && <div role="alert" className="mb-3 rounded border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">Não foi possível carregar as mesas. Confira a conexão e tente atualizar.</div>}
      {tables.isLoading && <p role="status" className="mb-3 text-sm text-zinc-400">Carregando mesas e comandas…</p>}
      {!tables.isLoading && !tables.isError && list.length === 0 && (
        <div className="py-8 text-center text-sm text-muted-foreground" data-testid="tables-empty">
          <p>{all.length ? "Nenhum atendimento corresponde à seleção." : "Nenhuma mesa ou comanda cadastrada."}</p>
          {!!all.length && <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Button size="sm" variant="outline" onClick={() => {
              setDesktopStatus("todas"); setDesktopSearch(""); setMobileSearch(""); setMobileFilter("todas");
              if (mobileSection === "fechar") { setMobileSection("mesa"); setKind("mesa"); }
            }}>Limpar busca e filtros</Button>
            {all.some((table) => table.kind !== kind) && <Button size="sm" variant="outline" onClick={() => {
              const otherKind = kind === "mesa" ? "comanda" : "mesa";
              setKind(otherKind); setMobileSection(otherKind); setDesktopStatus("todas"); setDesktopSearch("");
              setMobileSearch(""); setMobileFilter("todas");
            }}>{kind === "mesa" ? "Mostrar comandas" : "Mostrar mesas"}</Button>}
          </div>}
        </div>
      )}
      <div className={cn("grid min-w-0 items-start gap-3", !mobileMode && sortedList.length > 0 &&
        "xl:grid-cols-[minmax(0,1fr)_minmax(17rem,22rem)]")}>
      <div className="min-w-0">
      {!mobileMode && desktopView === "lista" && sortedList.length > 0 &&
        <section aria-label="Lista de atendimentos" className="rounded-lg border border-border bg-panel">
          <ul className="divide-y divide-border" data-testid="tables-list">
            {sortedList.map(table => (
              <li key={table.id}>
                <button type="button" disabled={workspaceLocked} onClick={() => setSelId(table.id)}
                  data-testid={`${table.kind === "comanda" ? "comanda" : "table"}-card-${table.number}`}
                  className="grid w-full min-w-0 gap-x-3 gap-y-1 px-3 py-2 text-left text-sm hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
                  <span className="min-w-0 wrap-anywhere font-semibold">{tableLabel(table)}{table.customer_name && <small className="block font-normal text-muted-foreground">{table.customer_name}</small>}</span>
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
                    <span className={cn("size-2 shrink-0 rounded-full", STATUS[table.status].dot)} />
                    {STATUS[table.status].label}
                    {readyTableIds.has(table.id) && <span className="font-semibold text-primary">Pedido pronto</span>}
                    {table.call && <span className="text-muted-foreground">{table.call === "garcom" ? "Chamou o garçom" : "Solicitou a conta"}</span>}
                  </span>
                  <span className="min-w-0 wrap-anywhere text-xs text-muted-foreground">{table.waiter_name || "—"}</span>
                  {table.order_id && <span className="text-xs tabular-nums sm:text-right">
                    {showTableTotals && <strong className="block">{brl(table.total)}</strong>}
                    {table.opened_at && <span className="text-muted-foreground">{minutesSince(table.opened_at, clock)} min</span>}
                  </span>}
                </button>
              </li>
            ))}
          </ul>
        </section>}
      {(mobileMode || desktopView === "grade") && ([
        { title: "Pedidos em andamento", items: sortedList.filter(t => t.status === "ocupada"), color: "bg-[#298858]" },
        { title: "Contas solicitadas", items: sortedList.filter(t => t.status === "conta"), color: "bg-[#a87322]" },
        { title: "Mesas reservadas", items: sortedList.filter(t => t.status === "reservada"), color: "bg-[#62518d]" },
        { title: kind === "mesa" ? "Mesas livres" : "Comandas livres", items: sortedList.filter(t => t.status === "livre"), color: "bg-[#656565]" },
      ]).filter(group => group.items.length > 0).map(group => (
        <section key={group.title} className="mb-3" aria-label={group.title}>
          <h2 className="mb-1.5 text-sm font-semibold text-foreground">{group.title} ({group.items.length})</h2>
          <div className={cn("grid gap-2", !mobileMode && compactTiles
            ? "grid-cols-[repeat(auto-fill,minmax(min(100%,5rem),1fr))]"
            : "grid-cols-[repeat(auto-fill,minmax(min(100%,6.5rem),1fr))]")} data-testid="tables-grid">
            {group.items.map(t => (
              <button key={t.id} type="button" disabled={workspaceLocked} onClick={() => setSelId(t.id)}
                data-testid={`${t.kind === "comanda" ? "comanda" : "table"}-card-${t.number}`}
                className={cn("relative flex min-w-0 flex-col items-center justify-between rounded px-2 py-1 text-center text-white transition-all hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary", mobileMode ? "min-h-28" : compactTiles ? "min-h-14" : "min-h-18", group.color)}>
                <span className="text-[10px] font-medium">{t.status === "livre" ? "ABRIR" : t.status === "reservada" ? "RESERVADA" :
                  [t.status === "conta" ? "CONTA" : "", t.opened_at ? `${minutesSince(t.opened_at, clock)} min` : ""].filter(Boolean).join(" · ")}</span>
                {t.call && <Bell className="absolute right-1 top-1 size-3 animate-pulse" aria-label="Chamada pendente" />}
                <span className="text-2xl font-bold tabular-nums">{String(t.number).padStart(2, "0")}</span>
                <span className="w-full truncate text-xs tabular-nums">{t.order_id && (mobileMode || showTableTotals) ? brl(t.total) : (t.name || t.customer_name || " ")}</span>
                {t.order_id && (t.customer_name || t.name) && (mobileMode || showTableTotals) &&
                  <span className="w-full truncate text-[10px]" title={t.customer_name || t.name}>{t.customer_name || t.name}</span>}
                {t.order_id && readyTableIds.has(t.id) && <span className="rounded bg-white/20 px-1.5 text-[10px] font-semibold">Pedido pronto</span>}
                {t.waiter_name && t.order_id && <span className="w-full truncate text-[10px]" title={t.waiter_name}>{t.waiter_name}</span>}
                {drafts[keyForDraft(t) ?? ""]?.length > 0 && <span className="text-xs font-medium">Rascunho</span>}
              </button>
            ))}
          </div>
        </section>
      ))}
      {canCreate && (!mobileMode || mobileSection !== "fechar") && !tables.isError && list.length > 0 && (
        <button type="button" onClick={() => setCreating(true)} data-testid="add-more-tile"
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-white/15 py-5 text-sm text-zinc-400 transition-colors duration-150 hover:border-primary/50 hover:text-white">
          <Plus className="size-4" /> Adicionar mais {kind === "mesa" ? "mesas" : "comandas"}
        </button>
      )}
      </div>
      {!mobileMode && sortedList.length > 0 &&
        <TableOverview choices={sortedList} selectedId={detailId} select={setDetailId} open={setSelId} clock={clock} locked={workspaceLocked}
          showTotal={showTableTotals} readyIds={readyTableIds} enabled={!sel && !tables.isError} />}
      </div>
      <NewTableDialog open={creating} kind={kind} existing={all.filter((t) => t.kind === kind)} onClose={() => setCreating(false)} />
      {sel && <TableWorkspace key={sel.id} clock={clock} table={sel} onClose={() => setSelId(null)}
        tables={all} canDelete={canCreate} draft={draftKey ? drafts[draftKey] : undefined} onDraftChange={storeDraft} />}
    </AppShell>
  );
}

function TableOverview({ choices, selectedId, select, open, clock, showTotal, readyIds, enabled, locked }:
  { choices: Table[]; selectedId: string | null; select: (id: string) => void; open: (id: string) => void;
    clock: number; showTotal: boolean; readyIds: Set<string>; enabled: boolean; locked: boolean }) {
  const table = choices.find((entry) => entry.id === selectedId) ?? choices.find((entry) => entry.order_id) ?? choices[0];
  const order = useQuery({
    queryKey: ["table-overview", table.id, table.order_id],
    queryFn: () => apiGet<Order | null>(`/tables/${table.id}/order`),
    enabled: enabled && Boolean(table.order_id),
    refetchInterval: 8000,
  });
  const current = order.data?.id === table.order_id ? order.data : null;
  const items = current?.items.filter((item) => !item.cancelled) ?? [];
  return <aside aria-label="Detalhes do atendimento" className="min-w-0 space-y-3 rounded-lg border border-border bg-panel p-3">
    <label className="grid gap-1 text-sm font-semibold">Detalhes do atendimento
      <select value={table.id} onChange={(event) => select(event.target.value)}
        className="min-w-0 rounded border border-border bg-elevated p-2 font-normal">
        {choices.map((entry) => <option value={entry.id} key={entry.id}>{tableLabel(entry)}</option>)}
      </select>
    </label>
    <dl className="grid grid-cols-2 gap-x-2 gap-y-2 text-sm">
      <div><dt className="text-muted-foreground">Situação</dt><dd>{readyIds.has(table.id) ? "Pedido pronto" : STATUS[table.status].label}</dd></div>
      {current && <div><dt className="text-muted-foreground">Pedido</dt><dd>#{current.number}</dd></div>}
      {table.customer_name && <div><dt className="text-muted-foreground">Cliente</dt><dd className="wrap-anywhere">{table.customer_name}</dd></div>}
      {table.people > 0 && <div><dt className="text-muted-foreground">Pessoas</dt><dd>{table.people}</dd></div>}
      {table.waiter_name && <div><dt className="text-muted-foreground">Operador</dt><dd className="wrap-anywhere">{table.waiter_name}</dd></div>}
      {table.opened_at && <div><dt className="text-muted-foreground">Abertura</dt><dd>{fmtTime(table.opened_at)} · {minutesSince(table.opened_at, clock)} min</dd></div>}
    </dl>
    {order.isError && <p role="alert" className="text-sm text-destructive">Não foi possível consultar os itens.</p>}
    {order.isFetching && !current && <p role="status" className="text-sm text-muted-foreground">Consultando itens…</p>}
    {items.length > 0 && <ul aria-label="Itens do atendimento" className="max-h-44 divide-y divide-border overflow-y-auto text-sm">
      {items.map((item) => <li key={item.id} className="flex justify-between gap-2 py-2">
        <span className="min-w-0 wrap-anywhere">{item.qty} × {item.name}</span>
        {showTotal && <span className="shrink-0 tabular-nums">{brl(item.qty * item.unit_price)}</span>}
      </li>)}
    </ul>}
    {showTotal && table.order_id && <p className="flex justify-between gap-2 rounded bg-muted p-2 font-semibold">
      <span>Consumo</span><span className="tabular-nums">{brl(table.total)}</span>
    </p>}
    <Button type="button" className="w-full" disabled={locked} onClick={() => open(table.id)}>
      {table.order_id ? "Abrir atendimento" : table.kind === "mesa" ? "Abrir mesa" : "Abrir comanda"}
    </Button>
  </aside>;
}

function NewTableDialog({ open, kind, existing, onClose }: { open: boolean; kind: Kind; existing: Table[]; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="border-white/10 bg-elevated sm:max-w-sm" data-testid="new-table-dialog">
        {open && <NewTableForm kind={kind} existing={existing} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function NewTableForm({ kind, existing, onClose }: { kind: Kind; existing: Table[]; onClose: () => void }) {
  const next = existing.reduce((m, t) => Math.max(m, t.number), kind === "comanda" ? 100 : 0) + 1;
  const [num, setNum] = useState(String(next));
  const [qty, setQty] = useState("1");
  const [name, setName] = useState("");
  const [seats, setSeats] = useState("4");
  const [batchFailure, setBatchFailure] = useState<string | null>(null);
  const start = Number(num);
  const count = Number(qty);
  const places = Number(seats);
  const valid = Number.isSafeInteger(start) && start > 0 &&
    Number.isSafeInteger(count) && count >= 1 && count <= 50 &&
    Number.isSafeInteger(start + count - 1) &&
    (kind !== "mesa" || (Number.isSafeInteger(places) && places >= 1));
  const create = useMutation({
    ...onlineMutation,
    mutationFn: async () => {
      if (!valid || batchFailure) throw new Error("Confira os dados antes de cadastrar.");
      const fresh = await onlineOperation(() => apiGet<Table[]>("/tables"));
      const conflict = fresh.find(t => t.kind === kind && t.number >= start && t.number < start + count);
      if (conflict) throw new Error(`Número ${conflict.number} já cadastrado. Escolha outro intervalo.`);
      const confirmed: number[] = [];
      for (let i = 0; i < count; i++) {
        const number = start + i;
        const body: TableIn = { number, kind, name: count === 1 ? name : name ? `${name} ${i + 1}` : "", seats: kind === "mesa" ? places : 4 };
        try {
          await onlineOperation(() => apiPost<Table>("/tables", body));
          confirmed.push(number);
        } catch (error) {
          const remaining = count - i - 1;
          setBatchFailure(`Confirmadas: ${confirmed.length ? confirmed.join(", ") : "nenhuma"}. Cadastro ${number} não confirmado. Não enviados: ${remaining}. Feche e confira a lista atualizada antes de tentar novamente.`);
          throw error;
        }
      }
      return count;
    },
    onSuccess: (n) => { toast.success(`${n} ${kind === "mesa" ? "mesa(s)" : "comanda(s)"} criada(s)`); invalidateTables(); onClose(); },
    onError: (e) => { toast.error(errMsg(e)); invalidateTables(); },
  });
  return (
    <>
      <DialogHeader><DialogTitle className="font-heading text-white">Nova {kind}</DialogTitle></DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        <div><Label htmlFor="new-table-number" className="text-xs text-zinc-400">Número inicial</Label><Input id="new-table-number" value={num} inputMode="numeric" onChange={(e) => setNum(e.target.value.replace(/\D/g, ""))} className="mt-1 font-mono" data-testid="new-table-number" /></div>
        <div><Label htmlFor="new-table-qty" className="text-xs text-zinc-400">Quantidade</Label><Input id="new-table-qty" value={qty} inputMode="numeric" onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} className="mt-1 font-mono" data-testid="new-table-qty" /></div>
        <div className="col-span-2"><Label htmlFor="new-table-name" className="text-xs text-zinc-400">Nome (opcional)</Label><Input id="new-table-name" value={name} placeholder={kind === "mesa" ? "Ex: Varanda, Salão VIP" : "Ex: Balcão bar"} onChange={(e) => setName(e.target.value)} className="mt-1" data-testid="new-table-name" /></div>
        {kind === "mesa" && <div><Label htmlFor="new-table-seats" className="text-xs text-zinc-400">Lugares</Label><Input id="new-table-seats" value={seats} inputMode="numeric" onChange={(e) => setSeats(e.target.value.replace(/\D/g, ""))} className="mt-1 font-mono" data-testid="new-table-seats" /></div>}
      </div>
      {!valid && <p role="status" className="text-sm text-muted-foreground">Informe número inicial e lugares inteiros positivos e quantidade entre 1 e 50.</p>}
      {batchFailure && <p role="alert" className="text-sm text-destructive" data-testid="table-batch-failure">{batchFailure}</p>}
      <Button disabled={!valid || !!batchFailure || create.isPending} onClick={() => create.mutate()} data-testid="new-table-save">
        {create.isPending ? "Criando…" : `Criar ${Number(qty) > 1 ? `${qty} ${kind}s` : kind}`}
      </Button>
    </>
  );
}

function RenameRow({ table, canDelete, onDeleted }: { table: Table; canDelete: boolean; onDeleted: () => void }) {
  const [name, setName] = useState(table.name);
  const save = useMutation({
    mutationFn: () => apiPut<Table>(`/tables/${table.id}`, { name, seats: table.seats }),
    onSuccess: () => { toast.success("Nome atualizado"); invalidateTables(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const del = useMutation({
    mutationFn: () => apiDelete(`/tables/${table.id}`),
    onSuccess: () => { toast.success(`${kindLabel(table.kind)} removida`); invalidateTables(); onDeleted(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <Input aria-label="Nome da mesa ou salão" className="min-w-0 grow basis-[12rem]" value={name} placeholder={`Nome da ${table.kind} (ex: Varanda, João)`} onChange={(e) => setName(e.target.value)} data-testid="table-rename-input" />
      <Button variant="outline" disabled={name === table.name || save.isPending} onClick={() => save.mutate()} data-testid="table-rename-save"><Pencil className="size-4" /> Salvar</Button>
      {canDelete && !table.order_id && (
        <Button variant="ghost" aria-label={`Excluir ${tableLabel(table)}`} onClick={() => window.confirm(`Excluir ${tableLabel(table)}?`) && del.mutate()} data-testid="table-delete-button"><Trash2 className="size-4" /></Button>
      )}
    </div>
  );
}

export function QrDialog({ table, onClose }: { table: Table | null; onClose: () => void }) {
  const url = table ? `${window.location.origin}/cardapio/${table.id}` : "";
  return (
    <Dialog open={!!table} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="border-white/10 bg-elevated sm:max-w-sm" data-testid="qr-dialog">
        <DialogHeader><DialogTitle className="font-heading text-white">QR Code · {table ? tableLabel(table) : ""}</DialogTitle></DialogHeader>
        <div className="print-area flex flex-col items-center gap-3 rounded-2xl bg-white p-6 text-black">
          <p className="font-heading text-lg font-semibold">Espeteria Churras Buguer</p>
          {table && <QRCodeSVG value={url} size={200} data-testid="qr-code-svg" />}
          <p className="text-sm">{table ? tableLabel(table) : ""} · Aponte a câmera e peça pelo celular</p>
        </div>
        <p className="break-all text-center text-xs text-zinc-500" data-testid="qr-url">{url}</p>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => window.print()} data-testid="qr-print-button">Imprimir</Button>
          <a href={url} target="_blank" rel="noreferrer" className="flex-1"><Button className="w-full" data-testid="qr-open-button">Abrir cardápio</Button></a>
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface Pending { key: string; product: Product; qty: number; notes: string; options: ChosenOption[]; labels: string[]; extra: number; customerName: string }

function guardWorkspaceUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}

function TableWorkspace({ clock, table, onClose, tables, canDelete, draft, onDraftChange }: {
  clock: number; table: Table; onClose: () => void;
  tables: Table[]; canDelete: boolean; draft?: Pending[]; onDraftChange: (items: SetStateAction<Pending[]>) => void;
}) {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const order = useQuery({
    queryKey: ["table-order", table.id, table.order_id],
    queryFn: () => apiGet<Order | null>(`/tables/${table!.id}/order`),
    enabled: !!table.order_id,
    refetchInterval: 8000,
  });
  const products = useQuery({ queryKey: ["products"], queryFn: ({ signal }) => apiGet<Product[]>("/products", signal) });
  const categories = useQuery({ queryKey: ["categories"], queryFn: ({ signal }) => apiGet<Category[]>("/categories", signal), staleTime: 60_000 });
  const [people, setPeople] = useState("2");
  const [name, setName] = useState("");
  const pending = draft ?? [];
  const setPending = onDraftChange;
  const [reviewOpen, setReviewOpen] = useState(false);
  const { context, offline } = useOffline();
  const [legacySubmission, setLegacySubmission] = useOperatorDraft<TableSubmission | null>(
    `apollo-table-send:${me?.id}:${table.id}:${table.order_id}`, null);
  const submissionKey = context && context.operator_id === me?.id && table.order_id
    ? tableSubmissionKey(context, table.id, table.order_id) : null;
  const submissionQuery = useQuery({
    queryKey: ["table-submission", submissionKey],
    queryFn: () => submissionKey ? readTableSubmission(submissionKey) : null,
    enabled: !!submissionKey,
    networkMode: "always",
    retry: false,
  });
  const submission = submissionQuery.data ?? legacySubmission;
  const pendingConfirmation = !!submission || (!!submissionKey && !submissionQuery.isSuccess);
  const itemProgress = useQuery({
    queryKey: ["table-item-progress", table.id, table.order_id],
    queryFn: () => apiGet<Record<string, string>>(`/tables/${table.id}/item-progress`),
    enabled: !!table.order_id,
    refetchInterval: 8000,
  });
  const [payOpen, setPayOpen] = useState(false);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [transferTo, setTransferTo] = useState("");
  const transferTargets = tables.filter((target) => target.id !== table.id && target.status === "livre" && !target.order_id);
  const transferTarget = transferTargets.find((target) => target.id === transferTo);
  const [mergeTo, setMergeTo] = useState("");
  const [preBill, setPreBill] = useState<"view" | "print" | null>(null);
  const [partialOpen, setPartialOpen] = useState(false);
  const [settlementOrderId, setSettlementOrderId] = useState<string>();
  const [customerSearchOpen, setCustomerSearchOpen] = useState(false);
  const [selectedOperation, setSelectedOperation] = useState<"transfer" | "copy" | null>(null);
  const [grouped, setGrouped] = useTablePreference(`apollo-table-grouped:${me?.id}`, true);
  const [showItemTimes, setShowItemTimes] = useTablePreference(`apollo-table-times:${me?.id}`, false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const printStatus = useTablePrintStatus(table.id, table.order_id);
  const confirmedPrints = new Set(printStatus.data?.flatMap((entry) => entry.attempt?.state === "operator_confirmed" ? entry.item_ids ?? [] : []));
  const spoolerItems = new Set(printStatus.data?.flatMap((entry) =>
    entry.attempt?.state === "spooler_accepted" || entry.attempt?.state === "operator_confirmed" ? entry.item_ids ?? [] : [],
  ));
  const [screenMode, setScreenMode] = useState<"wide" | "centered">("wide");
  const [headerCompact, setHeaderCompact] = useTablePreference(`apollo-table-header:${me?.id}`, false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [compactPanel, setCompactPanel] = useState<"catalog" | "order">("catalog");
  const [qrOpen, setQrOpen] = useState(false);
  const catalogSearchRef = useRef<HTMLInputElement>(null);
  const [organization, setOrganization] = useState<"transfer" | "merge" | null>(null);
  const productSearchRef = useRef<HTMLInputElement>(null);
  const [showDetails, setShowDetails] = useTablePreference(`apollo-table-details:${me?.id}`, true);
  const [removing, setRemoving] = useState<GroupedItem | null>(null);
  const [editingDraft, setEditingDraft] = useState<Pending | null>(null);

  const onErr = (e: unknown) => toast.error(errMsg(e));
  const openT = useMutation({
    mutationFn: () => apiPost<Table>(`/tables/${table!.id}/open`, { people: Number(people) || 1, customer_name: name }),
    onSuccess: () => { toast.success(`${tableLabel(table!)} aberta`); invalidateTables(); },
    onError: (error) => { onErr(error); invalidateTables(); },
  });
  const send = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const payload = JSON.stringify(pending.map((p) => ({ product_id: p.product.id, qty: p.qty, notes: p.notes, options: p.options, customer_name: p.customerName })));
      if (!table.order_id) throw new Error("Abra o atendimento antes de enviar.");
      if (submission && ((pending.length && submission.payload !== payload) || submission.orderId !== table.order_id)) {
        throw new Error("Confira o envio anterior antes de editar os itens.");
      }
      const proposed = submission ?? { ref: uid(), orderId: table.order_id, payload };
      const queueLocally = isOffline();
      if (queueLocally && !submissionKey) throw new Error("Valide seu acesso online antes de salvar um envio neste dispositivo.");
      const request = submissionKey
        ? await reserveTableSubmission(submissionKey, { ...proposed, autoSync: true })
        : proposed;
      if (submissionKey) queryClient.setQueryData(["table-submission", submissionKey], request);
      else setLegacySubmission(request);
      if (queueLocally) return "queued";
      try {
        await withRequestTimeout(signal => apiPost<Order>(`/tables/${table.id}/items`, {
          order_id: request.orderId, client_ref: request.ref, items: JSON.parse(request.payload),
          ...(submissionKey ? { sync_context: context } : {}),
        }, signal), 15_000);
      } catch (error) {
        if (submissionKey) {
          if (!(error instanceof ApiError) || [401, 408, 425, 429].includes(error.status) || error.status >= 500) {
            return "queued";
          }
          const remaining = [400, 422].includes(error.status)
            ? await clearTableSubmission(submissionKey, request.ref)
            : await pauseAutomaticTableSubmission(submissionKey, request.ref);
          queryClient.setQueryData(["table-submission", submissionKey], remaining);
        }
        throw error;
      }
      if (submissionKey) {
        const remaining = await clearTableSubmission(submissionKey, request.ref);
        queryClient.setQueryData(["table-submission", submissionKey], remaining);
      }
    },
    onSuccess: (result) => {
      setReviewOpen(false);
      if (result === "queued") {
        setPending([]);
        toast.info("Itens salvos neste dispositivo. Envio pendente de conexão.");
        return;
      }
      setLegacySubmission(null);
      void itemProgress.refetch();
      void queryClient.invalidateQueries({ queryKey: ["table-print-status", table.id, table.order_id] });
      toast.success("Pedido enviado para preparo", { style: { pointerEvents: "none" } });
      setPending([]);
      invalidateTables();
    },
    onError: (error) => {
      if (!submissionKey && error instanceof ApiError && [400, 401, 403, 422].includes(error.status)) setLegacySubmission(null);
      onErr(error);
      invalidateTables();
    },
  });

  const removeItems = useMutation({
    ...onlineMutation,
    mutationFn: (r: RemoveRequest) => onlineOperation(async () => {
      for (const line of r.lines) {
        if (isOffline()) throw new TypeError("Conexão interrompida durante o cancelamento.");
        await apiPost<Order>(`/tables/${table!.id}/items/${line.id}/cancel`, {
          reason: r.reason, manager_pin: r.manager_pin, qty: line.qty,
        });
      }
    }),
    onSuccess: (_d, r) => { toast.success(`${r.lines.reduce((s, l) => s + l.qty, 0)} un. apagada(s)`); setRemoving(null); invalidateTables(); },
    onError: (e) => { onErr(e); invalidateTables(); },
  });
  const status = useMutation({
    ...onlineMutation,
    mutationFn: (s: string) => onlineOperation(() => apiPatch<Table>(`/tables/${table!.id}/status`, { status: s })),
    onSuccess: () => invalidateTables(),
    onError: onErr,
  });
  const release = useMutation({
    ...onlineMutation,
    mutationFn: () => onlineOperation(() => apiPost<Table>(`/tables/${table!.id}/release`, { expected_order_id: table!.order_id })),
    onSuccess: () => { toast.success(`${tableLabel(table!)} liberada`); invalidateTables(); onClose(); },
    onError: onErr,
  });
  const cancelTable = useMutation({
    ...onlineMutation,
    mutationFn: (b: { reason: string; manager_pin?: string }) => onlineOperation(() => apiPost<Table>(`/tables/${table!.id}/cancel`, { ...b, expected_order_id: table!.order_id })),
    onSuccess: () => { toast.success(`${tableLabel(table!)} cancelada e liberada`); invalidateTables(); onClose(); },
    onError: onErr,
  });
  const clearCall = useMutation({ mutationFn: () => apiPost<Table>(`/tables/${table!.id}/clear-call`), onSuccess: invalidateTables });
  const transfer = useMutation({
    ...onlineMutation,
    mutationFn: (targetId: string) => onlineOperation(() => apiPost<Table>(`/tables/${table.id}/transfer`, { target_table_id: targetId, expected_order_id: table.order_id })),
    onSuccess: (t) => { toast.success(`Atendimento transferido para ${tableLabel(t)}`); setTransferTo(""); invalidateTables(); onClose(); },
    onError: (error) => { onErr(error); invalidateTables(); },
  });
  const merge = useMutation({
    ...onlineMutation,
    mutationFn: () => onlineOperation(() => apiPost<Table>(`/tables/${table!.id}/merge`, { target_table_id: mergeTo })),
    onSuccess: (t) => { toast.success(`Comandas reunidas em ${tableLabel(t)}`); setMergeTo(""); invalidateTables(); onClose(); },
    onError: onErr,
  });
  const pay = useMutation({
    ...onlineMutation,
    mutationFn: ({ payment, orderId }: { payment: PayIn; orderId: string }) =>
      onlineOperation(() => apiPost<SaleResult>(`/tables/${table.id}/pay`, { ...payment, expected_order_id: orderId })),
    onSuccess: (r) => {
      toast.success(`${tableLabel(table!)} fechada${r.order.change ? ` · Troco ${brl(r.order.change)}` : ""}`);
      setPayOpen(false); invalidateTables();
      if (getReceiptPref()) void printSimpleReceipt(r.order);
      if (r.invoice) setInvoice(r.invoice);
    },
    onError: onErr,
  });

  const consultPayment = async () => {
    setCheckingPayment(true);
    try {
      const latest = await apiGet<Order | null>(`/tables/${table.id}/order`);
      queryClient.setQueryData(["table-order", table.id, table.order_id], latest);
      invalidateTables();
      pay.reset();
      setPayOpen(false);
      toast.info(latest?.status === "aberto" ? "Comanda atualizada. Confira os valores antes de abrir o recebimento." : "Não há comanda aberta. Confira o histórico antes de cobrar.");
    } catch (error) {
      onErr(error);
    } finally {
      setCheckingPayment(false);
    }
  };

  const [optFor, setOptFor] = useState<Product | null>(null);
  const push = (p: Product, picked?: Picked) => setPending((c) => {
    if (!picked) {
      const i = c.findIndex((l) => l.product.id === p.id && !l.notes && !l.options.length && !l.customerName);
      if (i >= 0) return c.map((l, j) => (j === i ? { ...l, qty: Math.min(99, Number((l.qty + 1).toFixed(4))) } : l));
    }
    return [...c, { key: uid(), product: p, qty: 1, notes: "", customerName: "", options: picked?.options ?? [], labels: picked?.labels ?? [], extra: picked?.extra ?? 0 }];
  });
  const updateDraft = (line: Pending) => setPending((current) => current.map((entry) => entry.key === line.key ? line : entry));
  const changeQuantity = (line: Pending, amount: number) => {
    const qty = Math.min(99, Number((line.qty + amount).toFixed(4)));
    if (qty <= 0) setPending((current) => current.filter((entry) => entry.key !== line.key));
    else updateDraft({ ...line, qty });
  };
  const copySentItem = (item: OrderItem, product: Product, qty: number, edit = false) => {
    const labels = item.options ?? [];
    const options = (product.options ?? []).flatMap((group) => group.choices
      .filter((choice) => labels.includes(`${group.name}: ${choice.name}`))
      .map((choice) => ({ group: group.name, name: choice.name })));
    if (options.length !== labels.length || (product.options ?? []).some((group) => group.required && !options.some((option) => option.group === group.name))) {
      toast.error("Os opcionais mudaram. Selecione o produto no catálogo para revisar as opções atuais.");
      return;
    }
    const extra = options.reduce((sum, option) => sum + (product.options.find((group) => group.name === option.group)?.choices.find((choice) => choice.name === option.name)?.price ?? 0), 0);
    const line = { key: uid(), product, qty, notes: item.notes, options, labels, extra, customerName: item.customer_name ?? "" };
    if (edit) setEditingDraft(line);
    else setPending((current) => [...current, line]);

  };
  const addPending = (p: Product) => (p.options?.length ? setOptFor(p) : push(p));
  const o = table?.order_id ? order.data ?? null : null;
  const items = (o?.items ?? []);
  const visibleProducts = (products.data ?? []).filter((product) => product.active && (product.channels?.includes("comanda") ?? true));

  const busy = openT.isPending || send.isPending || removeItems.isPending || status.isPending ||
    release.isPending || cancelTable.isPending || transfer.isPending || merge.isPending || pay.isPending;
  const nestedOpen = catalogOpen || !!organization || customerSearchOpen || !!selectedOperation || qrOpen || reviewOpen || partialOpen || !!settlementOrderId || payOpen || preBill || !!invoice || !!removing || !!editingDraft || !!optFor;
  useEffect(() => {
    if (!table.order_id || pendingConfirmation || busy || (nestedOpen && (!catalogOpen || optFor))) return;
    const focusSearch = (event: KeyboardEvent) => {
      if (event.key !== "F3" || event.defaultPrevented) return;
      event.preventDefault();
      if (!catalogOpen) setCompactPanel("catalog");
      requestAnimationFrame(() => {
        const input = (catalogOpen ? catalogSearchRef : productSearchRef).current;
        input?.focus();
        input?.select();
      });
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, [table.order_id, nestedOpen, pendingConfirmation, busy, catalogOpen, optFor]);
  const editingOpening = !table.order_id && (people !== "2" || !!name.trim());
  const [editingCustomers, setEditingCustomers] = useState(false);
  const requestClose = () => {
    if (busy || nestedOpen || queryClient.isMutating()) return;
    if ((editingOpening || editingCustomers) && !window.confirm("Descartar os dados de atendimento ainda não salvos?")) return;
    onClose();
  };
  useEffect(() => {
    if (!busy && !partialOpen) return;
    const guard = (event: BeforeUnloadEvent) => guardWorkspaceUnload(event);
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [busy, partialOpen]);

  const progressLabel = (id: string) => {
    const status = itemProgress.data?.[id];
    return status === "novo" ? "Aguardando preparo" : status === "preparo" ? "Em preparo" :
      status === "pronto" ? "Pronto para entrega" : status === "entregue" ? "Entregue" : "Preparo sem registro por item";
  };
  const sentActions = (group: GroupedItem, item?: OrderItem) => {
    if (!item && group.lines.length === 1) item = items.find((entry) => entry.id === group.lines[0].id);
    const original = item;
    const product = item && products.data?.find((entry) => entry.id === item.product_id && entry.active);
    return <ItemActions name={group.name}>
      {original && product && <DropdownMenuItem onClick={() => copySentItem(original, product, 1)}>Adicionar +1 para revisão</DropdownMenuItem>}
      {original && product && <DropdownMenuItem onClick={() => {
        copySentItem(original, product, original.qty, true);
      }}>Duplicar e editar</DropdownMenuItem>}
      <DropdownMenuItem disabled={offline} onClick={() => setRemoving(group)}>{item ? "Diminuir / cancelar com justificativa" : "Cancelar itens do grupo"}</DropdownMenuItem>
      {!item && <DropdownMenuItem onClick={() => setGrouped(false)}>Ver lançamentos individuais</DropdownMenuItem>}
    </ItemActions>;
  };

  const hasItems = items.some((item) => !item.cancelled);
  const requestCancellation = () => {
    const reason = window.prompt(`Motivo do cancelamento de ${tableLabel(table)}:`);
    if (!reason || reason.trim().length < 3) return;
    const manager_pin = canCancel(me) ? undefined : window.prompt("Sem permissão. PIN de um operador autorizado:") ?? "";
    cancelTable.mutate({ reason, manager_pin });
  };
  const draftTotal = pending.reduce((sum, item) => sum + item.qty * (item.product.price + item.extra), 0);
  const confirmedCount = items.filter(item => !item.cancelled).length;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) requestClose(); }} disablePointerDismissal>
      <DialogContent className="apollo-station-window" data-layout={screenMode} showCloseButton={false}
        initialFocus={headingRef}>
      <section aria-labelledby="table-workspace-heading" className="apollo-station" data-layout={screenMode} data-testid="table-sheet">
        <header className="apollo-station-header">
          <div className="min-w-0">
            <DialogTitle ref={headingRef} tabIndex={-1} id="table-workspace-heading" className="font-heading text-lg font-semibold leading-tight" data-testid="table-sheet-title">Atendimento — {kindLabel(table.kind)} {table.number}</DialogTitle>
            <p id="table-workspace-context" hidden={headerCompact} className="text-sm text-muted-foreground">{table.name && `${table.name} · `}{STATUS[table.status].label}{o && ` · Pedido #${o.number}`}</p>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="rounded border border-border px-2 py-1 text-xs" role="status">{offline ? "Offline" : "Online"}</span>
                {table.order_id && <DropdownMenu modal={false}>
                  <DropdownMenuTrigger className="inline-flex min-h-10 items-center gap-2 rounded-md border border-border px-3 text-xs font-medium hover:bg-muted">
                    <Ellipsis className="size-4" aria-hidden="true" /> Mais opções
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="grid w-[min(30rem,calc(100vw-1.5rem))] grid-cols-1 gap-1 overflow-y-auto overscroll-contain rounded-md border border-border p-2 min-[30rem]:grid-cols-2" data-testid="table-more-options">
                    <DropdownMenuGroup className="min-w-0">
                    <DropdownMenuLabel>Atendimento</DropdownMenuLabel>
                    <DropdownMenuItem disabled={offline || !transferTargets.length || pendingConfirmation || !!pending.length} onClick={() => setOrganization("transfer")}>Transferir mesa</DropdownMenuItem>
                    {canDelete && <DropdownMenuItem disabled={offline || pendingConfirmation || !!pending.length || !tables.some((target) => target.id !== table.id && !!target.order_id)} onClick={() => setOrganization("merge")}>Juntar contas</DropdownMenuItem>}
                    {canDelete && (o?.status === "em_quitacao"
                      ? <DropdownMenuItem onClick={() => setSettlementOrderId(o.id)}>Abrir quitação de cotas</DropdownMenuItem>
                      : <DropdownMenuItem disabled={offline || pendingConfirmation || !!pending.length || !hasItems}
                          onClick={() => setPartialOpen(true)}>Dividir por cliente ou itens</DropdownMenuItem>)}
                    <DropdownMenuItem disabled={offline || status.isPending} onClick={() => status.mutate(table.status === "conta" ? "ocupada" : "conta")}>{table.status === "conta" ? "Voltar para ocupada" : "Marcar conta"}</DropdownMenuItem>
                    <DropdownMenuItem disabled={offline || pendingConfirmation || !!pending.length || release.isPending || hasItems} onClick={() => release.mutate()}>Liberar mesa</DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" disabled={offline || pendingConfirmation || !!pending.length || cancelTable.isPending} onClick={requestCancellation}>Cancelar atendimento</DropdownMenuItem>
                    <DropdownMenuItem disabled={offline || !o || busy} onClick={() => setCustomerSearchOpen(true)}>
                      {o?.registered_customer_id ? "Trocar cliente cadastrado" : "Vincular cliente cadastrado"}
                    </DropdownMenuItem>
                    </DropdownMenuGroup>
                    <DropdownMenuGroup className="min-w-0">
                    <DropdownMenuLabel>Pedido e conferência</DropdownMenuLabel>
                    <DropdownMenuItem disabled={!items.some((item) => !item.cancelled)} onClick={() => setPreBill("view")}>Consultar conta</DropdownMenuItem>
                    <DropdownMenuItem disabled={!items.some((item) => !item.cancelled)} onClick={() => setPreBill("print")}>Imprimir conferência</DropdownMenuItem>
                    <DropdownMenuItem disabled={!o || !hasItems || offline || busy} onClick={() => {
                      if (!o) return;
                      const lines = new Map<string, number>();
                      for (const item of items) {
                        if (!item.cancelled) lines.set(item.name, (lines.get(item.name) ?? 0) + item.qty);
                      }
                      const quantity = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
                      const summary = [
                        `${kindLabel(table.kind)} ${table.number} · Pedido #${o.number}`,
                        ...Array.from(lines, ([name, qty]) => `${quantity.format(qty)} × ${name}`),
                        `Total do pedido: ${brl(o.total)}`,
                      ].join("\n");
                      const url = new URL("https://wa.me/");
                      url.searchParams.set("text", summary);
                      window.open(url.toString(), "_blank", "noopener,noreferrer");
                    }}>Compartilhar resumo no WhatsApp</DropdownMenuItem>
                    {pending.length > 0 && <DropdownMenuItem disabled={busy || pendingConfirmation} onClick={() => setReviewOpen(true)}>Revisar lançamento</DropdownMenuItem>}
                    {me?.role === "admin" && o && <DropdownMenuItem disabled={busy || editingCustomers}
                      onClick={() => navigate(`/auditoria?registro=${encodeURIComponent(o.id)}`)}>Consultar auditoria do atendimento</DropdownMenuItem>}
                    {(me?.role === "admin" || me?.role === "caixa") && (["transfer", "copy"] as const).map((operation) => (
                      <DropdownMenuItem key={operation} disabled={offline || busy || pendingConfirmation || !!pending.length ||
                        !items.some((item) => !item.cancelled) || !tables.some((target) => target.id !== table.id && !!target.order_id)}
                        onClick={() => setSelectedOperation(operation)}>
                        {operation === "transfer" ? "Transferir itens selecionados" : "Copiar parte do pedido"}
                      </DropdownMenuItem>
                    ))}

                    <DropdownMenuItem onClick={() => setShowDetails((value) => !value)}>
                      {showDetails ? "Ocultar detalhes dos itens" : "Exibir detalhes dos itens"}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setGrouped((value) => !value)}>
                      {grouped ? "Ver lançamentos individuais" : "Agrupar itens iguais"}
                    </DropdownMenuItem>
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>}
            <div id="table-workspace-display" hidden={headerCompact}><DisplayMenu label="Tela" /></div>
            <Button type="button" variant="outline" size="icon" aria-expanded={!headerCompact}
              aria-controls="table-workspace-context table-workspace-display"
              aria-label={headerCompact ? "Expandir cabeçalho" : "Recolher cabeçalho"}
              onClick={() => setHeaderCompact((compact) => !compact)}>
              {headerCompact ? <ChevronDown /> : <ChevronUp />}
            </Button>
            <Button type="button" variant="outline" size="icon"
              aria-label={screenMode === "wide" ? "Centralizar área de atendimento" : "Expandir área de atendimento"}
              title={screenMode === "wide" ? "Centralizar área de atendimento" : "Expandir área de atendimento"}
              onClick={() => setScreenMode((mode) => mode === "wide" ? "centered" : "wide")}>
              {screenMode === "wide" ? <Minimize /> : <Maximize />}
            </Button>
            <Button variant="outline" onClick={requestClose} disabled={busy || partialOpen} data-testid="table-workspace-close">Voltar</Button>
          </div>
        </header>
        <div className="apollo-station-body" data-testid="table-workspace-panels" data-active-panel={compactPanel}>
          {table.order_id && <div role="group" aria-label="Área de atendimento" className="apollo-station-switcher">
            <Button variant={compactPanel === "catalog" ? "default" : "outline"} aria-pressed={compactPanel === "catalog"} onClick={() => setCompactPanel("catalog")}>Catálogo</Button>
            <Button variant={compactPanel === "order" ? "default" : "outline"} aria-pressed={compactPanel === "order"} onClick={() => setCompactPanel("order")}>Comanda ({confirmedCount + pending.length})</Button>
          </div>}
          <details className="apollo-station-details" open={table.order_id ? undefined : true}>
            <summary data-testid="table-details-trigger" className="cursor-pointer font-semibold">Dados do atendimento
              <span className="ml-2 font-normal text-muted-foreground">
                {table.people ?? 0} pessoas · {table.customers?.length || (table.customer_name ? 1 : 0)} clientes vinculados
              </span>
            </summary>
            <div className="mt-2 grid min-w-0 gap-2 @min-[42rem]:grid-cols-2">
                <p className="flex items-start gap-2 text-sm"><Clock className="size-4 shrink-0" /> <span>{table.opened_at ? `${minutesSince(table.opened_at, clock)} min de ocupação · desde ${fmtTime(table.opened_at)}` : "Aguardando abertura"}</span></p>
                <p className="flex items-start gap-2 text-sm"><Users className="size-4 shrink-0" /> <span>{table.people ?? 0} pessoas presentes{table.waiter_name ? ` · Garçom: ${table.waiter_name}` : " · Garçom não atribuído"}</span></p>
                {table.customer_name && <p className="text-sm text-muted-foreground">{table.customer_name}</p>}
                <Button variant="outline" onClick={() => setQrOpen(true)} data-testid="table-qr-button"><QrCode className="size-4" /> QR {table.kind === "mesa" ? "da mesa" : "da comanda"}</Button>
                <RenameRow key={table.id + table.name} table={table} canDelete={canDelete} onDeleted={onClose} />
                {table.order_id && <>
                  {o?.registered_customer_name && <p className="mb-2 text-sm text-foreground">
                    Cliente cadastrado: <strong>{o.registered_customer_name}</strong>
                  </p>}
                  <TableCustomers key={table.id + (table.order_id ?? "")} table={table} onDirtyChange={setEditingCustomers} />
                </>}
              {table.call && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-sm text-foreground">
                  <span className="flex items-center gap-2"><Bell className="size-4" /> Cliente {table.call === "conta" ? "pediu a conta" : "chamou o garçom"}</span>
                  <Button size="xs" variant="outline" onClick={() => clearCall.mutate()} data-testid="table-clear-call">Atendido</Button>
                </div>
              )}

            </div>
          </details>
          {table.order_id ? <>
            <section className="apollo-station-panel apollo-station-catalog @container" aria-label="Catálogo de produtos">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Catálogo de produtos</h2>
                <Button type="button" size="sm" variant="outline" disabled={send.isPending || !!submission}
                  onClick={() => setCatalogOpen(true)} data-testid="open-table-catalog">Abrir cardápio</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => productSearchRef.current?.focus()} data-testid="add-items-button"><Search className="size-4" /> Localizar · F3</Button>
              </div>
              <fieldset disabled={send.isPending || !!submission} className="min-w-0" aria-label="Produtos disponíveis">
                {!catalogOpen && <ProductGrid products={visibleProducts} categories={categories.data ?? []} onAdd={addPending} compact searchInputRef={productSearchRef} searchTestId="table-product-search" />}
              </fieldset>
            </section>
            <section className="apollo-station-panel apollo-station-order" aria-label="Itens do pedido">
              {!!pending.length && <fieldset disabled={send.isPending || !!submission} className="mb-4 min-w-0 space-y-3 rounded-lg border border-primary/35 bg-background p-2">
                <legend className="px-1 text-sm font-semibold">Rascunho · {brl(draftTotal)}</legend>
                      {pending.map((p, i) => (
                        <div key={p.key} className="flex flex-wrap items-center gap-2 text-sm" data-testid={`pending-line-${i}`}>
                          <Button size="icon-xs" variant="outline" onClick={() => setPending((c) => c.flatMap((x, j) => j !== i ? [x] : x.qty <= 1 ? [] : [{ ...x, qty: Number((x.qty - 1).toFixed(4)) }]))}><Minus /></Button>
                          <SaleQuantityInput qty={p.qty} unit={p.product.sale_unit}
                            onChange={(qty) => setPending((current) => current.map((line) => line.key === p.key ? { ...line, qty } : line))} />
                          <Button size="icon-xs" variant="outline" onClick={() => setPending((c) => c.map((x, j) => (j === i ? { ...x, qty: Math.min(99, Number((x.qty + 1).toFixed(4))) } : x)))}><Plus /></Button>
                          <ItemActions name={p.product.name}>
                            <DropdownMenuItem onClick={() => changeQuantity(p, 1)}>Adicionar +1</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => changeQuantity(p, -1)}>Diminuir −1</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setEditingDraft(p)}>Editar</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setEditingDraft({ ...p, key: uid() })}>Duplicar e editar</DropdownMenuItem>
                            <DropdownMenuItem variant="destructive" onClick={() => setPending((current) => current.filter((line) => line.key !== p.key))}>Remover do rascunho</DropdownMenuItem>
                          </ItemActions>
                          <span className="min-w-0 basis-full wrap-anywhere">{p.product.name}{p.labels.length > 0 && <span className="block text-xs text-primary">{p.labels.join(" · ")}</span>}</span>
                          <select aria-label="Cliente responsável pelo item" value={p.customerName} onChange={e => setPending(old => old.map((line, j) => j === i ? { ...line, customerName: e.target.value } : line))}
                            className="w-full min-w-0 rounded-md border border-white/15 bg-panel px-2 py-1 text-xs" data-testid={`pending-customer-${i}`}>
                            <option value="">Mesa inteira</option>
                            {(table.customers ?? []).map(customer => <option key={customer} value={customer}>{customer}</option>)}
                          </select>
                          <Input value={p.notes} placeholder="Observação: sem cebola, ponto da carne..." aria-label={`Observação do item ${p.product.name}`} onChange={(e) => setPending((c) => c.map((x, j) => j === i ? { ...x, notes: e.target.value } : x))} className="w-full text-sm" data-testid={`pending-notes-${i}`} />
                        </div>
                      ))}
                <Button variant="ghost" size="sm" onClick={() => {
                  if (window.confirm("Descartar os itens ainda não enviados?")) setPending([]);
                }}>Descartar rascunho</Button>
              </fieldset>}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                    <div className="flex items-center gap-2"><strong className="text-sm text-foreground">Itens do Pedido ({confirmedCount})</strong></div>
                    <button type="button" onClick={() => setGrouped((g) => !g)} className="rounded-full border border-white/10 px-3 py-1 text-xs text-zinc-300 transition-colors duration-150 hover:border-primary/50" data-testid="toggle-group-items">
                      {grouped ? "Ver item a item (cancelar)" : "Agrupar quantidades"}
                    </button>
                  </div>
                  <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={showDetails} onChange={(event) => setShowDetails(event.target.checked)} /> Exibição completa</label>
                  <label className="mt-2 flex min-h-10 items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={showItemTimes} onChange={(event) => setShowItemTimes(event.target.checked)} data-testid="toggle-item-times" /> Mostrar horário dos lançamentos</label>
                  {grouped ? (
                    <div className="mt-2 space-y-0 divide-y divide-white/10 rounded-sm border border-white/10" data-testid="table-order-grouped">
                      {groupItems(items).map((g) => (
                        <div key={g.key} className="flex flex-wrap items-center gap-3 bg-muted/35 px-3 py-3 text-sm" data-testid="grouped-line">
                          <span className="min-w-8 font-mono text-primary" data-testid="grouped-line-qty">{g.sale_unit === "un" ? `${g.qty}x` : formatSaleQuantity(g.qty, g.sale_unit)}</span>
                          <div className="min-w-0 grow basis-[8rem]">
                            <p className="wrap-anywhere text-foreground">{g.name}</p>
                            <p className="text-xs text-muted-foreground">{[...new Set(g.lines.map((line) => progressLabel(line.id)))].join(" · ")}</p>
                            {g.lines.length > 0 && g.lines.every((line) => spoolerItems.has(line.id)) && <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">{g.lines.every((line) => confirmedPrints.has(line.id)) ? "Impressão confirmada pelo operador" : "Aceito pelo spooler"}</p>}
                            {showDetails && g.options.length > 0 && <p className="wrap-anywhere text-xs text-primary">{g.options.join(" · ")}</p>}
                            {showDetails && g.notes.length > 0 && <p className="wrap-anywhere text-xs text-amber-300">{g.notes.join(" · ")}</p>}
                            <p className="text-xs text-zinc-400">Cliente: {g.customer_name || "Mesa inteira"}{g.ordered_by ? ` · Lançado por: ${g.ordered_by}` : ""}{showItemTimes && g.lines.some((line) => line.ordered_at) ? ` · Horário: ${g.lines.filter((line) => line.ordered_at).map((line) => fmtTime(line.ordered_at!)).join(", ")}` : ""}</p>
                          </div>
                          <span className="font-mono text-xs text-zinc-500">{brl(g.unit_price)}</span>
                          <span className="font-mono text-zinc-200">{brl(g.total)}</span>
                          {o?.status === "aberto" && !submission && sentActions(g)}
                        </div>
                      ))}
                      {items.length === 0 && <p className="py-6 text-center text-sm text-zinc-500">Comanda vazia. Adicione itens.</p>}
                    </div>
                  ) : (
                  <div className="mt-2 space-y-2" data-testid="table-order-items">
                    {items.map((i) => (
                      <div key={i.id} className={cn("flex flex-wrap items-center gap-2 rounded-lg bg-panel px-2 py-2 text-sm", i.cancelled && "opacity-40 line-through")}>
                        <span className="font-mono text-zinc-400">{i.sale_unit && i.sale_unit !== "un" ? formatSaleQuantity(i.qty, i.sale_unit) : `${i.qty}x`}</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-foreground">{i.name}</p>
                          <p className="text-xs text-muted-foreground">{i.cancelled ? "Cancelado" : progressLabel(i.id)}</p>
                          {spoolerItems.has(i.id) && !i.cancelled && <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">{confirmedPrints.has(i.id) ? "Impressão confirmada pelo operador" : "Aceito pelo spooler"}</p>}
                          {showDetails && i.options?.length > 0 && <p className="truncate text-xs text-primary">{i.options.join(" · ")}</p>}
                          {(i.cancel_reason || (showDetails && i.notes)) && <p className="truncate text-xs text-amber-300">{i.cancel_reason || i.notes}</p>}
                          <p className="text-xs text-zinc-400">Cliente: {i.customer_name || "Mesa inteira"}{i.ordered_by ? ` · Lançado por: ${i.ordered_by}` : ""}{showItemTimes && i.ordered_at ? ` · Horário: ${fmtTime(i.ordered_at)}` : ""}</p>
                        </div>
                        <span className="font-mono text-xs text-muted-foreground">{brl(i.unit_price)} un.</span>
                        <span className="font-mono text-zinc-200">{brl(i.qty * i.unit_price)}</span>
                        {o?.status === "aberto" && !submission && !i.cancelled && sentActions(groupItems([i])[0], i)}
                      </div>
                    ))}
                    {items.length === 0 && <p className="py-6 text-center text-sm text-zinc-500">Comanda vazia. Adicione itens.</p>}
                  </div>
                  )}
                  {submissionQuery.isError && <p role="alert" className="mt-4 text-sm text-red-500">Não foi possível verificar o envio salvo neste dispositivo.</p>}
                  {submission && <p role="status" className="mt-4 text-sm text-amber-600 dark:text-amber-300">{offline ? "Envio salvo neste dispositivo. Aguardando conexão." : "Envio aguardando confirmação. Confira ou reenvie os mesmos itens."}</p>}
              {table.order_id && <TablePrintStatusList status={printStatus} />}
              {offline && <p role="status" data-testid="table-online-required" className="mt-3 text-sm text-amber-600 dark:text-amber-300">Transferência, cancelamento e recebimento exigem conexão.</p>}
            </section>
          </> : <section className="apollo-station-panel">
                <div className="mt-6 space-y-4 rounded-2xl border border-border bg-panel p-4">
                  <p className="text-sm text-foreground">Abrir {table.kind === "comanda" ? "comanda" : "mesa"}</p>
                  <div className="grid gap-3 @min-[35rem]:grid-cols-2">
                    <div><Label htmlFor="table-people" className="text-sm text-muted-foreground">Pessoas</Label><Input id="table-people" value={people} onChange={(e) => setPeople(e.target.value)} inputMode="numeric" className="mt-1" data-testid="open-table-people-input" /></div>
                    <div><Label htmlFor="table-customer" className="text-sm text-muted-foreground">Cliente</Label><Input id="table-customer" value={name} onChange={(e) => setName(e.target.value)} className="mt-1" data-testid="open-table-name-input" /></div>
                  </div>
                  <Button className="w-full" onClick={() => openT.mutate()} disabled={openT.isPending} data-testid="open-table-button">Abrir {table.kind === "comanda" ? "comanda" : "mesa"}</Button>
                  <div className="flex flex-wrap gap-2">
                    {(["livre", "ocupada", "reservada"] as const).map((st) => (
                      <Button key={st} size="sm" variant={table.status === st ? "default" : "outline"} disabled={offline || status.isPending}
                        onClick={() => status.mutate(st)} data-testid={`table-status-${st}`}>{STATUS[st].label}</Button>
                    ))}
                  </div>
                </div>
          </section>}
        </div>
        {table.order_id && <footer className="apollo-station-footer">
          <dl className="flex min-w-0 flex-wrap gap-x-5 gap-y-1 text-xs">
            {pending.length > 0 && <div><dt className="text-muted-foreground">Rascunho</dt><dd className="font-mono font-semibold" data-testid="table-draft-total">{brl(draftTotal)}</dd></div>}
            <div><dt className="text-muted-foreground">Enviados</dt><dd className="font-semibold">{confirmedCount}</dd></div>
            <div><dt className="text-muted-foreground">Subtotal</dt><dd className="font-semibold">{brl(o?.subtotal ?? table.total)}</dd></div>
            {!!o?.discount && <div><dt className="text-muted-foreground">Desconto</dt><dd>{brl(o.discount)}</dd></div>}
            {!!o?.service_fee && <div><dt className="text-muted-foreground">Serviço</dt><dd>{brl(o.service_fee)}</dd></div>}
            <div><dt className="text-muted-foreground">Total</dt><dd className="font-mono text-base font-semibold" data-testid="table-order-total">{brl(o?.status === "em_quitacao" ? table.total : o?.total ?? table.total)}</dd></div>
          </dl>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setPreBill("view")} disabled={!hasItems} data-testid="request-bill-button"><Receipt className="size-4" /> Pré-conta</Button>
            <Button variant="outline" size="sm" disabled={(!pending.length && !submission) || send.isPending || (pendingConfirmation && !submission)} onClick={() => setReviewOpen(true)} data-testid="send-to-kitchen-button"><Send className="size-4" /> {submission ? "Conferir envio pendente" : `Revisar envio (${pending.length})`}</Button>
            {me?.role === "garcom" && <Button size="sm" variant="outline" onClick={() => { if (window.confirm("Solicitar fechamento desta conta ao caixa?")) status.mutate("conta"); }} disabled={offline || status.isPending || pendingConfirmation || !!pending.length || !hasItems || table.status === "conta"} data-testid="waiter-request-close">{table.status === "conta" ? "Conta solicitada" : "Solicitar fechamento"}</Button>}
            {canDelete && (o?.status === "em_quitacao"
              ? <Button size="sm" onClick={() => setSettlementOrderId(o.id)}><Receipt className="size-4" /> Receber cotas</Button>
              : <Button size="sm" className="bg-emerald-700 text-white hover:bg-emerald-600" onClick={() => setPayOpen(true)}
                  disabled={offline || pendingConfirmation || !!pending.length || !hasItems || pay.isPending}
                  data-testid="close-table-button"><Receipt className="size-4" /> Pagamento</Button>)}
          </div>
        </footer>}
      </section>
      <Dialog open={catalogOpen} onOpenChange={(open) => { if (!open && !optFor) setCatalogOpen(false); }} disablePointerDismissal>
        <DialogContent initialFocus={catalogSearchRef} showCloseButton={false}
          className="grid h-[min(42rem,calc(100dvh-1rem))] max-h-none max-w-[min(68rem,calc(100vw-1rem))] grid-rows-[auto_minmax(0,1fr)_auto] gap-2 overflow-hidden p-3 sm:max-w-[min(68rem,calc(100vw-1rem))]">
          <DialogHeader><DialogTitle>Cardápio · {tableLabel(table)}</DialogTitle></DialogHeader>
          <fieldset className="min-w-0 overflow-y-auto overscroll-contain" disabled={send.isPending || !!submission}>
            <ProductGrid products={visibleProducts} categories={categories.data ?? []} onAdd={addPending} compact
              searchInputRef={catalogSearchRef} searchTestId="table-catalog-search" />
          </fieldset>
          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
            <p role="status">Rascunho · <strong>{brl(draftTotal)}</strong></p>
            <Button type="button" variant="outline" onClick={() => setCatalogOpen(false)}>Voltar ao atendimento</Button>
          </footer>
          <OptionsDialog product={optFor} onClose={() => setOptFor(null)} onConfirm={push} />
        </DialogContent>
      </Dialog>
      <QrDialog table={qrOpen ? table : null} onClose={() => setQrOpen(false)} />
      <Dialog open={!!organization} onOpenChange={(open) => { if (!open && !busy) setOrganization(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{organization === "transfer" ? "Transferir mesa" : "Juntar contas"}</DialogTitle></DialogHeader>
          {organization === "transfer" ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Select value={transferTarget?.id ?? ""} onValueChange={(v: string) => setTransferTo(v)} disabled={offline || !transferTargets.length || transfer.isPending}>
                      <SelectTrigger className="min-w-0 flex-1" data-testid="transfer-select"><SelectValue placeholder="Transferir para…">{(v) => v ? (() => { const x = tables.find((t) => t.id === v); return x ? tableLabel(x) : ""; })() : "Transferir para…"}</SelectValue></SelectTrigger>
                      <SelectContent>
                        {transferTargets.map((t) => <SelectItem key={t.id} value={t.id}>{tableLabel(t)}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Button variant="outline" disabled={offline || pendingConfirmation || !!pending.length || transfer.isPending || !transferTarget} onClick={() => {
                      if (transferTarget && window.confirm(`Transferir o atendimento de ${tableLabel(table)} para ${tableLabel(transferTarget)}?`)) {
                        transfer.mutate(transferTarget.id);
                      }
                    }} data-testid="transfer-button"><ArrowRightLeft className="size-4" /> Transferir</Button>
                  </div>
          ) : <>
                  {(me?.role === "admin" || me?.role === "caixa") && <div className="mt-3 space-y-2 rounded-lg border border-white/10 p-3" data-testid="merge-tables-panel">
                    <p className="text-xs text-zinc-300">Juntar contas — escolha a mesa que receberá todos os itens</p>
                    <div className="flex flex-wrap gap-2">
                      <Select value={mergeTo} onValueChange={(v: string) => setMergeTo(v)}>
                        <SelectTrigger className="min-w-0 flex-1" data-testid="merge-select"><SelectValue placeholder="Mesa de destino">{(v) => v ? (() => { const x = tables.find(t => t.id === v); return x ? tableLabel(x) : ""; })() : "Mesa de destino"}</SelectValue></SelectTrigger>
                        <SelectContent>{tables.filter(t => t.id !== table.id && !!t.order_id).map(t => <SelectItem key={t.id} value={t.id}>{tableLabel(t)}</SelectItem>)}</SelectContent>
                      </Select>
                      <Button variant="outline" data-testid="merge-button" disabled={offline || pendingConfirmation || !!pending.length || !mergeTo || merge.isPending} onClick={() => { const dst = tables.find(t => t.id === mergeTo); if (dst && window.confirm(`Juntar ${tableLabel(table)} em ${tableLabel(dst)}? Os itens serão transferidos e a mesa de origem será liberada.`)) merge.mutate(); }}>Juntar</Button>
                    </div>
                    <p className="text-xs text-zinc-500">Disponível para caixa e administrador. Requer banco de dados com transações.</p>
                  </div>}
          </>}
        </DialogContent>
      </Dialog>
      <Dialog open={reviewOpen} onOpenChange={(open) => { if (!send.isPending) setReviewOpen(open); }}>
        <DialogContent className="grid max-h-[93dvh] grid-rows-[auto_minmax(0,1fr)_auto] gap-2 overflow-hidden p-3 sm:max-w-2xl" data-testid="waiter-review-dialog">
          <DialogHeader><DialogTitle>Revisar pedido antes de enviar</DialogTitle></DialogHeader>
          <div className="min-h-0 min-w-0 space-y-2 overflow-y-auto overscroll-contain">
          <p className="text-sm text-muted-foreground">{tableLabel(table)} · Confira itens, quantidades e observações. Nenhum item foi enviado ainda.</p>
          <div className="space-y-2">{pending.map((p) => <div key={p.key} className="rounded-lg border border-border p-3 text-sm"><div className="flex justify-between gap-3"><strong>{p.qty} × {p.product.name}</strong><span>{brl(p.qty * (p.product.price + p.extra))}</span></div>{p.labels.length > 0 && <p className="text-muted-foreground">{p.labels.join(" · ")}</p>}{p.customerName && <p>Cliente: {p.customerName}</p>}{p.notes.trim() && <p className="font-medium text-amber-500">Obs.: {p.notes}</p>}</div>)}</div>
          {submission && !pending.length && <p role="status">Envio recuperado deste dispositivo. Confirme para conferir os itens com o servidor.</p>}
          </div>
          <footer className="space-y-2 border-t border-border pt-2">
          {!!pending.length && <p className="text-right font-semibold">Total dos novos itens: {brl(pending.reduce((sum, p) => sum + p.qty * (p.product.price + p.extra), 0))}</p>}
          <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" disabled={send.isPending || !!submission} onClick={() => setReviewOpen(false)}>Editar itens</Button><Button type="button" disabled={(!pending.length && !submission) || send.isPending} onClick={() => send.mutate()} data-testid="waiter-confirm-send"><Send className="size-4" /> Confirmar envio</Button></div>
          </footer>
        </DialogContent>
      </Dialog>
      {customerSearchOpen && o && <RegisteredCustomerDialog table={table} order={o} offline={offline} onClose={() => setCustomerSearchOpen(false)} />}
      {selectedOperation && o && <SelectedItemsDialog table={table} order={o} tables={tables} operation={selectedOperation}
        offline={offline} onClose={() => setSelectedOperation(null)} />}
      <RemoveItemDialog group={removing} needsPin={!canCancel(me)} pending={removeItems.isPending} onClose={() => setRemoving(null)} onConfirm={(r) => removeItems.mutate(r)} />
      {table && preBill && (
        <PreBillDialog table={table} order={o} open printEnabled={preBill === "print"} onClose={() => setPreBill(null)}
          onPrinted={() => { if (table.status !== "conta") status.mutate("conta"); setPreBill(null); }} />
      )}
      {table && <PartialBillDialog key={table.id} table={table} items={items} open={partialOpen} onClose={() => setPartialOpen(false)}
        onCreated={(orderId) => { setPartialOpen(false); setSettlementOrderId(orderId); invalidateTables(); }} />}
      {settlementOrderId && <BillSettlementDialog orderId={settlementOrderId} onClose={() => setSettlementOrderId(undefined)} />}
      <PaymentDialog open={payOpen} onOpenChange={setPayOpen} subtotal={o?.subtotal ?? 0} items={o?.items.filter((item) => !item.cancelled)} defaultService={10}
        title={`Fechamento · ${table ? tableLabel(table) : ""}`} pending={pay.isPending} connectionRequired={offline}
        review={pay.error instanceof UncertainOperationError ? { pending: checkingPayment, consult: () => void consultPayment() } : undefined}
        onConfirm={(p) => { if (o && o.id === table.order_id) pay.mutate({ payment: p, orderId: o.id }); }} />
      <InvoiceDialog invoice={invoice} onClose={() => setInvoice(null)} />
      {editingDraft && <DraftItemDialog line={editingDraft} onClose={() => setEditingDraft(null)} onSave={(line) => {
        if (pending.some((entry) => entry.key === line.key)) updateDraft(line);
        else setPending((current) => [...current, line]);
        setEditingDraft(null);
      }} />}
      {!catalogOpen && <OptionsDialog product={optFor} onClose={() => setOptFor(null)} onConfirm={push} />}
      </DialogContent>
    </Dialog>
  );
}

function useTablePreference(key: string, fallback: boolean) {
  const [value, setValue] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === null ? fallback : saved === "true";
    } catch {
      return fallback;
    }
  });
  return [value, (next: boolean | ((value: boolean) => boolean)) => {
    const updated = typeof next === "function" ? next(value) : next;
    setValue(updated);
    try { localStorage.setItem(key, String(updated)); } catch { /* Keep the current choice in memory. */ }
  }] as const;
}

function RegisteredCustomerDialog({ table, order, offline, onClose }: {
  table: Table; order: Order; offline: boolean; onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [selection, setSelection] = useState("");
  const term = search.trim();
  const customers = useQuery({
    queryKey: ["table-registered-customers", term],
    queryFn: () => apiGet<{ id: string; name: string }[]>(`/tables/customer-search?q=${encodeURIComponent(term)}`),
    enabled: term.length >= 2 && !offline,
  });
  const link = useMutation({
    mutationFn: () => onlineOperation(() => apiPut<Order>(`/tables/${table.id}/registered-customer`, {
      order_id: order.id, customer_id: selection,
    })),
    onSuccess: () => { invalidateTables(); toast.success("Cliente vinculado ao atendimento."); onClose(); },
  });
  return <Dialog open onOpenChange={(open) => { if (!open && !link.isPending) onClose(); }}>
    <DialogContent className="sm:max-w-md" data-testid="table-registered-customer-dialog">
      <DialogTitle>Buscar cliente cadastrado</DialogTitle>
      <Label htmlFor="table-customer-search">Nome do cliente</Label>
      <Input id="table-customer-search" autoFocus maxLength={80} value={search}
        onChange={(event) => { setSearch(event.target.value); setSelection(""); }} />
      {offline && <p role="status">Reconecte para consultar os clientes.</p>}
      {!offline && term.length < 2 && <p className="text-sm text-muted-foreground">Digite pelo menos duas letras.</p>}
      {term.length >= 2 && customers.isFetching && <p role="status">Buscando clientes…</p>}
      {customers.isError && <p role="alert">{errMsg(customers.error)}</p>}
      {customers.isSuccess && customers.data.length === 0 && <p role="status">Nenhum cliente encontrado.</p>}
      <fieldset className="max-h-56 space-y-2 overflow-y-auto">
        <legend className="sr-only">Clientes encontrados</legend>
        {customers.data?.map((customer) => <label key={customer.id} className="flex min-h-10 items-center gap-3 rounded-lg border border-border px-3">
          <input type="radio" name="registered-table-customer" checked={selection === customer.id} onChange={() => setSelection(customer.id)} />
          <span className="min-w-0 wrap-anywhere">{customer.name}</span>
        </label>)}
      </fieldset>
      {link.isError && <p role="alert" className="text-destructive">{errMsg(link.error)}</p>}
      <Button disabled={!selection || link.isPending || offline} onClick={() => link.mutate()}>Vincular ao atendimento</Button>
    </DialogContent>
  </Dialog>;
}

function SelectedItemsDialog({ table, order, tables, operation, offline, onClose }: {
  table: Table; order: Order; tables: Table[]; operation: "transfer" | "copy"; offline: boolean; onClose: () => void;
}) {
  const [targetId, setTargetId] = useState("");
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [attempt, setAttempt] = useState<{ signature: string; ref: string }>();
  const targets = tables.filter((target) => target.id !== table.id && !!target.order_id);
  const target = targets.find((row) => row.id === targetId);
  const submit = useMutation({
    mutationFn: (request: { source_order_id: string; target_table_id: string; target_order_id: string;
      item_quantities: Record<string, number>; operation: "transfer" | "copy"; client_ref: string }) =>
      onlineOperation(() => apiPost<OkOut>(`/tables/${table.id}/selected-items`, request)),
    onSuccess: () => {
      invalidateTables();
      void queryClient.invalidateQueries({ queryKey: ["table-item-progress"] });
      void queryClient.invalidateQueries({ queryKey: ["kds"] });
      toast.success(operation === "copy" ? "Itens copiados." : "Itens transferidos.");
      onClose();
    },
  });
  const uncertain = submit.error instanceof UncertainOperationError;
  const items = order.items.filter((item) => !item.cancelled);
  const sendSelection = () => {
    if (submit.isPending) return;
    if (uncertain && submit.variables) {
      submit.mutate(submit.variables);
      return;
    }
    if (!target?.order_id) return;
    const request = { source_order_id: order.id, target_table_id: target.id, target_order_id: target.order_id,
      item_quantities: selected, operation };
    const signature = JSON.stringify(request);
    const ref = attempt?.signature === signature ? attempt.ref : uid();
    setAttempt({ signature, ref });
    submit.mutate({ ...request, client_ref: ref });
  };
  const selectedItems = items.filter((item) => item.id in selected);
  return <Dialog open onOpenChange={(open) => { if (!open && !submit.isPending && !uncertain) onClose(); }}>
    <DialogContent className="sm:max-w-lg" data-testid="table-selected-items-dialog">
      <DialogTitle>{operation === "copy" ? "Copiar parte do pedido" : "Transferir itens selecionados"}</DialogTitle>
      <Label htmlFor="selected-items-target">Atendimento de destino</Label>
      <select id="selected-items-target" className="min-h-10 w-full rounded-lg border border-border bg-panel px-2"
        value={targetId} disabled={submit.isPending || uncertain} onChange={(event) => setTargetId(event.target.value)}>
        <option value="">Selecione uma mesa ou comanda aberta</option>
        {targets.map((row) => <option key={row.id} value={row.id}>{tableLabel(row)}</option>)}
      </select>
      <fieldset disabled={submit.isPending || uncertain} className="max-h-[40vh] space-y-2 overflow-y-auto">
        <legend className="sr-only">Lançamentos disponíveis</legend>
        {items.map((item) => <label key={item.id} className="flex min-h-11 items-center gap-2 rounded-lg border border-border p-2">
          <input type="checkbox" checked={item.id in selected} disabled={!(item.id in selected) && Object.keys(selected).length >= 100}
            onChange={(event) => setSelected((old) => {
              const next = { ...old };
              if (event.target.checked) next[item.id] = item.qty;
              else delete next[item.id];
              return next;
            })} />
          <span className="min-w-0 flex-1 wrap-anywhere">{item.qty} × {item.name}</span>
          <span className="shrink-0">{brl(item.qty * item.unit_price)}</span>
        </label>)}
      </fieldset>
      <p className="text-sm">{selectedItems.length} selecionado(s) · {brl(selectedItems.reduce((sum, item) => sum + item.qty * item.unit_price, 0))}</p>
      {operation === "copy" && <p className="text-sm text-muted-foreground">A cópia mantém os preços e gera novos lançamentos de estoque e preparo no destino.</p>}
      {submit.isError && <p role="alert" className="text-destructive">{uncertain
        ? "Resultado incerto. Repita o mesmo envio para conferir sem duplicar." : errMsg(submit.error)}</p>}
      {uncertain && <Button variant="outline" onClick={() => {
        if (window.confirm("Confira o destino antes de iniciar outra operação. Fechar esta janela?")) onClose();
      }}>Sair para conferir o destino</Button>}
      <Button disabled={offline || (!uncertain && (!target || !Object.keys(selected).length)) || submit.isPending} onClick={sendSelection}>
        {uncertain ? "Repetir envio" : operation === "copy" ? "Confirmar cópia" : "Confirmar transferência"}
      </Button>
    </DialogContent>
  </Dialog>;
}

function ItemActions({ name, children }: { name: string; children: React.ReactNode }) {
  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger aria-label={`Ações de ${name}`} className="grid size-10 shrink-0 place-items-center rounded-md border border-border hover:bg-muted">
      <Ellipsis className="size-5" />
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-max max-w-[min(18rem,calc(100vw-2rem))]">
      {children}
      <DropdownMenuItem>Voltar</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}

function DraftItemDialog({ line, onClose, onSave }: { line: Pending; onClose: () => void; onSave: (line: Pending) => void }) {
  const [draft, setDraft] = useState(line);
  const [optionsOpen, setOptionsOpen] = useState(false);
  return <>
    <Dialog open onOpenChange={(open) => { if (!open && !optionsOpen) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogTitle>Editar · {line.product.name}</DialogTitle>
        <div className="flex items-center gap-2">
          <Button variant="outline" aria-label="Diminuir quantidade" disabled={draft.qty <= 1} onClick={() => setDraft({ ...draft, qty: Number((draft.qty - 1).toFixed(4)) })}>−</Button>
          <SaleQuantityInput qty={draft.qty} unit={draft.product.sale_unit} onChange={(qty) => setDraft({ ...draft, qty })} />
          <Button variant="outline" aria-label="Aumentar quantidade" disabled={draft.qty >= 99} onClick={() => setDraft({ ...draft, qty: Math.min(99, Number((draft.qty + 1).toFixed(4))) })}>+</Button>
        </div>
        <Input aria-label="Observação do rascunho" maxLength={500} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
        {!!line.product.options?.length && <Button variant="outline" onClick={() => setOptionsOpen(true)}>Editar opcionais</Button>}
        <Button onClick={() => onSave(draft)}>Salvar rascunho</Button>
      </DialogContent>
    </Dialog>
    <OptionsDialog product={optionsOpen ? line.product : null} initialOptions={draft.options}
      onClose={() => setOptionsOpen(false)} onConfirm={(_, picked) => setDraft({ ...draft, ...picked })} />
  </>;
}

interface PartialBillPreview {
  revision: string;
  order_id: string;
  subtotal: number;
  remaining_subtotal: number;
  items: { item_id: string; name: string; qty: number }[];
}

function PartialBillDialog({ table, items, open, onClose, onCreated }: { table: Table; items: Order["items"]; open: boolean; onClose: () => void; onCreated: (orderId: string) => void }) {
  const { offline } = useOffline();
  const [simulate, setSimulate] = useState(false);
  const tableId = table.id;
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [selectedCustomer, setSelectedCustomer] = useState("");
  const customers = table.customers ?? [];
  const selectCustomer = (name: string) => {
    setSelectedCustomer(name);
    setQuantities(name ? Object.fromEntries(items.filter(i => !i.cancelled && i.customer_name === name).map(i => [i.id, String(i.qty)])) : {});
    setPreview(null);
  };
  const [preview, setPreview] = useState<PartialBillPreview | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [clientRef, setClientRef] = useState(() => uid());
  const request = useQuery({
    queryKey: ["table-split-request", tableId],
    queryFn: () => apiGet<{ request: { id: string; quantities: Record<string, number>; subtotal: number } | null }>(`/tables/${tableId}/split-request`),
    enabled: open,
    refetchInterval: 8000,
  });
  const dismiss = useMutation({
    mutationFn: () => apiDelete(`/tables/${tableId}/split-request`),
    onSuccess: () => { toast.success("Solicitação removida"); void request.refetch(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const importRequest = () => {
    const q = request.data?.request?.quantities;
    if (!q) return;
    const valid = Object.fromEntries(items.filter(i => !i.cancelled && q[i.id] > 0).map(i => [i.id, String(Math.min(i.qty, q[i.id]))]));
    if (!Object.keys(valid).length) { toast.error("Itens não estão mais disponíveis"); return; }
    setSelectedCustomer(""); setQuantities(valid); setPreview(null);
    toast.info("Itens carregados. Confira e calcule antes de receber.");
  };
  const available = items.filter((i) => !i.cancelled);
  const eligible = (item: Order["items"][number]) =>
    !selectedCustomer || !item.customer_name || item.customer_name === selectedCustomer;
  const selection = Object.fromEntries(available
    .filter(item => eligible(item) && Number(quantities[item.id]) > 0)
    .map(item => [item.id, Number(quantities[item.id])]));

  const calculation = useMutation({
    mutationFn: (selection: Record<string, number>) => apiPost<PartialBillPreview>(
      `/tables/${tableId}/partial-bill/preview`, { quantities: selection }),
    onSuccess: setPreview,
    onError: (e) => toast.error(errMsg(e)),
  });
  const payment = useMutation({
    ...onlineMutation,
    mutationFn: ({ payment: p, quote }: { payment: PayIn; quote: PartialBillPreview }) =>
      onlineOperation(() => apiPost<SaleResult>(`/tables/${tableId}/partial-bill/pay`, {
        quantities: Object.fromEntries(quote.items.map(item => [item.item_id, item.qty])),
        payment: { ...p, emit_invoice: false },
        client_ref: clientRef,
        customer_name: selectedCustomer,
        expected_order_id: quote.order_id,
        expected_revision: quote.revision,
        expected_subtotal: quote.subtotal,
        expected_remaining_subtotal: quote.remaining_subtotal,
      })),
    onSuccess: (result) => {
      toast.success(`Pagamento parcial registrado: ${brl(result.order.total)}`);
      if (getReceiptPref()) void printSimpleReceipt(result.order);
      setPayOpen(false); setPreview(null); setQuantities({}); setSelectedCustomer(""); setClientRef(uid());
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      invalidateTables(); void queryClient.invalidateQueries({ queryKey: ["pending-split-requests"] }); onClose();
    },
    onError: (e) => {
      toast.error(errMsg(e));
      if (e instanceof ApiError && e.status === 409) {
        setPayOpen(false); setPreview(null); invalidateTables();
      }
    },
  });
  const consultPartialPayment = async () => {
    setCheckingPayment(true);
    try {
      if (!preview) return;
      const latest = await apiGet<Order | null>(`/tables/${tableId}/order`);
      if (latest?.id !== preview.order_id || latest.status !== "aberto") {
        setPayOpen(false); setPreview(null); invalidateTables();
      }
      payment.reset();
      toast.info("Comanda consultada. Confira o atendimento e os valores antes de confirmar.");
    } catch (error) {
      toast.error(errMsg(error));
    } finally {
      setCheckingPayment(false);
    }
  };
  return (
    <>
    <Dialog open={open} onOpenChange={(v) => { if (!v) { setSimulate(false); onClose(); } }}>
      <DialogContent className="@container flex max-h-[94dvh] flex-col gap-0 overflow-hidden border-border bg-elevated p-0 sm:max-w-5xl">
        <DialogHeader className="shrink-0 border-b border-border p-3 pr-12">
          <DialogTitle>Divisão da conta por itens</DialogTitle>
          <p className="text-sm text-muted-foreground">{table.name || (table.kind === "mesa" ? "Mesa" : "Comanda") + " " + table.number}</p>
        </DialogHeader>
        <div className="flex shrink-0 flex-wrap gap-2 border-b border-border p-2" role="group" aria-label="Modalidade de divisão">
          <Button type="button" size="sm" variant={simulate ? "outline" : "default"}
            aria-pressed={!simulate} onClick={() => setSimulate(false)} disabled={payOpen || calculation.isPending}>Quitação por itens</Button>
          <Button type="button" size="sm" variant={simulate ? "default" : "outline"}
            aria-pressed={simulate} onClick={() => setSimulate(true)} disabled={payOpen || calculation.isPending}>Simular rateio</Button>
        </div>
        {simulate ? <BillAllocationPreview key={table.order_id} table={table} items={items} offline={offline} onCreated={onCreated} /> :
        <form onSubmit={(event) => { event.preventDefault(); if (!calculation.isPending && !payOpen && Object.keys(selection).length) calculation.mutate(selection); }}
          className="grid min-h-0 min-w-0 gap-px overflow-y-auto bg-border @min-[49rem]:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <section className="min-w-0 space-y-2 bg-elevated p-3 @min-[49rem]:order-2" aria-label="Pessoa responsável">
        <h3 className="text-sm font-semibold">Pessoas na conta</h3>
        <p className="text-sm text-muted-foreground">Selecione um cliente para carregar os itens atribuídos a ele.</p>
        <div className="space-y-1">
          <Label htmlFor="partial-bill-customer">Cliente responsável pelo pagamento</Label>
          <select id="partial-bill-customer" disabled={calculation.isPending || payOpen} value={selectedCustomer} onChange={e => selectCustomer(e.target.value)}
            className="w-full min-w-0 rounded-md border border-white/15 bg-panel p-3 text-sm" data-testid="partial-bill-customer">
            <option value="">Seleção manual / itens compartilhados</option>
            {customers.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
        {request.data?.request && <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3" data-testid="cashier-qr-split-request">
          <p className="text-sm font-semibold text-amber-200">Divisão solicitada pelo QR Code</p>
          <p className="mt-1 text-sm">Valor informado pelo cliente: {brl(request.data.request.subtotal)}</p>
          <p className="mt-1 text-xs text-zinc-400">Confira os itens e preços atuais antes de receber.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" size="sm" className="h-auto min-h-8 whitespace-normal" disabled={calculation.isPending || payOpen} onClick={importRequest}>Carregar itens solicitados</Button>
            <Button type="button" size="sm" variant="outline" disabled={dismiss.isPending} onClick={() => dismiss.mutate()}>Descartar</Button>
          </div>
        </div>}
        </section>
        <section className="min-w-0 space-y-2 bg-elevated p-3 @min-[49rem]:order-1" aria-label="Itens da conta">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Itens da conta</h3>
          <Button type="button" size="sm" variant="outline" disabled={calculation.isPending || payOpen || !Object.keys(selection).length}
            onClick={() => { setQuantities({}); setPreview(null); }}>Limpar seleção</Button>
        </div>
        <div className="space-y-2">
          {available.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-3 rounded-lg bg-panel p-3">
              <span className="min-w-0 text-sm wrap-anywhere">{item.name} · {brl(item.unit_price)} (até {item.qty})<span className="block text-xs text-zinc-400">{item.customer_name || "Mesa inteira"}</span></span>
              <Input aria-label={`Quantidade de ${item.name}`} className="w-20 shrink-0" type="number" min={0} max={item.qty} step={item.sale_unit === "kg" || item.sale_unit === "L" ? "0.0001" : "1"} disabled={calculation.isPending || payOpen || (!eligible(item))} value={quantities[item.id] ?? ""} placeholder="0"
                onChange={(e) => { setQuantities((old) => ({ ...old, [item.id]: e.target.value })); setPreview(null); }} />
            </div>
          ))}
        </div>
        </section>
        <section className="min-w-0 space-y-2 bg-elevated p-3 @min-[49rem]:order-3" aria-label="Resumo da divisão">
        <h3 className="text-sm font-semibold">Resumo da divisão</h3>
        <Button type="submit" disabled={calculation.isPending || payOpen || !Object.keys(selection).length}>Calcular divisão</Button>
        {preview && <div className="rounded-xl border border-white/10 p-3 text-sm">
          <p>{selectedCustomer || "Itens selecionados"} <strong className="block text-lg text-primary">{brl(preview.subtotal)}</strong></p>
          <p>Restante na mesa: <strong>{brl(preview.remaining_subtotal)}</strong></p>
          <p className="mt-2 text-amber-300">Pagamento parcial com comprovante não fiscal.</p>
          <Button type="button" className="mt-3 h-auto min-h-9 w-full whitespace-normal" onClick={() => setPayOpen(true)}>Receber itens selecionados</Button>
        </div>}
        </section>
        </form>}
      </DialogContent>
    </Dialog>
    <PaymentDialog open={payOpen} onOpenChange={setPayOpen} subtotal={preview?.subtotal ?? 0} items={preview?.items} defaultService={10} partialMode title="Recebimento parcial (não fiscal)" pending={payment.isPending} connectionRequired={offline}
      review={payment.error instanceof UncertainOperationError ? { pending: checkingPayment, consult: () => void consultPartialPayment() } : undefined}
      onConfirm={(p) => { if (preview) payment.mutate({ payment: p, quote: preview }); }} />
    </>
  );
}

function TableCustomers({ table, onDirtyChange }: { table: Table; onDirtyChange: (dirty: boolean) => void }) {
  const [draft, setDraft] = useState("");
  const [saved, setSaved] = useState<string[]>(table.customers?.length ? table.customers : table.customer_name ? [table.customer_name] : []);
  const [names, setNames] = useState(saved);
  useEffect(() => {
    onDirtyChange(Boolean(draft.trim()) || JSON.stringify(names) !== JSON.stringify(saved));
    return () => onDirtyChange(false);
  }, [draft, names, onDirtyChange, saved]);
  const save = useMutation({
    mutationFn: (customers: string[]) => apiPut<Table>(`/tables/${table.id}/customers`, { customers }),
    onSuccess: (updated) => { setSaved(updated.customers ?? []); setNames(updated.customers ?? []); invalidateTables(); toast.success("Clientes da mesa atualizados"); },
    onError: (error) => toast.error(errMsg(error)),
  });
  const add = () => {
    const name = draft.trim();
    if (!name || name.length > 80 || names.some(n => n.toLowerCase() === name.toLowerCase())) {
      toast.error("Informe um nome válido, sem duplicar clientes"); return;
    }
    if (names.length >= 50) { toast.error("Limite de 50 clientes por mesa"); return; }
    setNames(old => [...old, name]); setDraft("");
  };
  return <section className="min-w-0 rounded-lg border border-border bg-panel p-2" data-testid="table-customers">
    <p className="flex items-center gap-2 text-sm font-semibold"><Users className="size-4" /> Clientes nesta mesa ({names.length})</p>
    <div className="mt-2 flex flex-wrap gap-2">
      {names.map((name, index) => <span key={index} className="flex min-w-0 max-w-full items-center gap-2 rounded-full border border-border px-2 py-1 text-xs wrap-anywhere">
        {name}<button type="button" aria-label={`Remover ${name}`} onClick={() => setNames(old => old.filter((_, i) => i !== index))} className="text-red-300">×</button>
      </span>)}
    </div>
    <div className="mt-3 flex flex-wrap gap-2">
      <Input className="min-w-0 grow basis-[12rem]" value={draft} maxLength={80} placeholder="Nome do cliente" onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(); } }} data-testid="table-customer-name" />
      <Button type="button" variant="outline" onClick={add} disabled={!draft.trim()}>Adicionar</Button>
    </div>
    <Button className="mt-2 w-full" type="button" disabled={save.isPending} onClick={() => save.mutate(names)} data-testid="table-save-customers">Salvar clientes</Button>
  </section>;
}
