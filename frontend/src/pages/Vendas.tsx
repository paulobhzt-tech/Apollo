import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Lock, Printer, RotateCcw, Search, X } from "lucide-react";
import BillSettlementDialog from "@/components/BillSettlementDialog";
import { printSimpleReceipt } from "@/lib/receipt";
import { toast } from "sonner";
import AppShell, { useWorkspaceFocus, PageHeader, Stat } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiGet, apiPost } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { brl, canCancel, errMsg, fmtDateTime, formatSaleQuantity, payLabel, SOURCE_LABEL } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import type { Order, OrderItem } from "@/lib/types";
import { cn } from "@/lib/utils";

type Target = { kind: "order"; order: Order } | { kind: "item"; order: Order; item: OrderItem };

const STATUS_BADGE: Record<Order["status"], { label: string; cls: string }> = {
  pago: { label: "Pago", cls: "border-emerald-400/30 text-emerald-700 dark:text-emerald-300" },
  em_quitacao: { label: "Quitação de cotas", cls: "border-amber-400/30 text-amber-800 dark:text-amber-300" },
  aberto: { label: "Em aberto", cls: "border-amber-400/30 text-amber-800 dark:text-amber-300" },
  cancelado: { label: "Estornado", cls: "border-red-400/30 text-red-700 dark:text-red-300" },
};
const orderBadge = (order: Order) => {
  if (order.bill_share_id) return { label: "Recibo de cota", cls: STATUS_BADGE.pago.cls };
  if (order.closed_by_partial_payments) {
    return (order.bill_balance_cents ?? 0) > 0
      ? { label: "Saldo reaberto", cls: STATUS_BADGE.em_quitacao.cls }
      : { label: "Quitado em partes", cls: STATUS_BADGE.pago.cls };
  }
  return STATUS_BADGE[order.status];
};
const origin = (o: Order) => o.table_label || (o.table_number ? `Mesa ${o.table_number}` : SOURCE_LABEL[o.source]);

export default function Vendas() {
  const { workspaceOnly, focusControl } = useWorkspaceFocus();
  const { data: me } = useMe();
  const allowed = canCancel(me);
  const q = useQuery({ queryKey: ["orders-history"], queryFn: () => apiGet<Order[]>("/orders?limit=200"), refetchInterval: 15000 });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<Order["status"] | "todos" | "quitado">("todos");
  const [selectedSale, setSelectedSale] = useState<string>();
  const [target, setTarget] = useState<Target | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const filterRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (event.key !== "F3" || event.defaultPrevented || target || document.querySelector('[role="dialog"][data-open]')) return;
      event.preventDefault();
      if (filterRef.current) filterRef.current.open = true;
      searchRef.current?.focus();
      searchRef.current?.select();
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, [target]);
  const orders = q.isError ? [] : (q.data ?? []).filter(order => {
    if (statusFilter === "todos") return true;
    if (order.closed_by_partial_payments) return (order.bill_balance_cents ?? 0) > 0 ? statusFilter === "em_quitacao" : statusFilter === "quitado";
    return order.status === statusFilter;
  });
  const s = search.trim().toLowerCase();
  const exactNumber = /^#(\d+)$/.exec(s)?.[1];
  const matchesOrderNumber = (order: Order) =>
    exactNumber ? String(order.number) === exactNumber : String(order.number).includes(s);
  const matchesItem = (order: Order, item: OrderItem) =>
    matchesOrderNumber(order) || (!exactNumber && item.name.toLowerCase().includes(s));
  const sales = orders.filter((order) => matchesOrderNumber(order) || order.items.some((item) => matchesItem(order, item)));
  const items = sales.flatMap((o) => o.items.filter((item) => matchesItem(o, item)).map((i) => ({ o, i })));
  const quantities = new Map<NonNullable<OrderItem["sale_unit"]>, number>();
  for (const { i } of items) {
    if (i.cancelled) continue;
    const unit = i.sale_unit ?? "un";
    quantities.set(unit, (quantities.get(unit) ?? 0) + i.qty);
  }
  const quantitySummary = [...quantities].map(([unit, qty]) => formatSaleQuantity(qty, unit)).join(" · ");
  const detail = sales.find((order) => order.id === selectedSale) ?? sales[0];
  const paid = sales.filter((o) => o.status === "pago");
  const refunded = sales.reduce((t, o) => t + (o.status === "cancelado" && o.paid_at ? o.total : 0) + o.refunded_total, 0);

  return (
    <AppShell workspaceOnly={workspaceOnly} roles={["caixa"]}>
      <PageHeader title="Histórico de Vendas" subtitle="Últimos itens vendidos, estornos e cancelamentos" actions={focusControl} />
      <div className="@container">
      <div className="grid min-w-0 items-start gap-2 @min-[65rem]:grid-cols-[11rem_minmax(0,1fr)]">
      <details ref={filterRef} open className="min-w-0 rounded border border-border bg-panel p-2">
        <summary className="mb-2 cursor-pointer text-sm font-semibold">Filtros de vendas <kbd className="text-xs text-muted-foreground">F3</kbd></summary>
        <label htmlFor="history-search" className="text-xs font-semibold">Localizar venda</label>
        <div className="relative mt-1">
          <Search aria-hidden="true" className="absolute left-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input ref={searchRef} id="history-search" aria-keyshortcuts="F3" placeholder="Produto ou pedido" value={search} onChange={(e) => setSearch(e.target.value)}
            className="min-w-0 pl-7" data-testid="history-search-input" />
        </div>
        <label htmlFor="history-status" className="mt-2 block text-xs font-semibold">Situação</label>
        <select id="history-status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
          className="mt-1 w-full rounded border border-border bg-elevated px-2 py-1.5 text-sm">
          <option value="todos">Todas</option>
          {Object.entries(STATUS_BADGE).filter(([value]) => value !== "em_quitacao").map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
          <option value="em_quitacao">Cotas ou saldo reaberto</option>
          <option value="quitado">Quitado em partes</option>
        </select>
        {(search || statusFilter !== "todos") && <Button size="sm" variant="ghost" className="mt-1" onClick={() => { setSearch(""); setStatusFilter("todos"); }}>Limpar filtros</Button>}
      </details>
      <div className="min-w-0">
      {q.isError && <div role="alert" className="mb-2 flex flex-wrap items-center gap-2 rounded border border-border bg-panel p-2 text-sm">
        Falha ao carregar o histórico.
        <Button size="sm" variant="outline" onClick={() => void q.refetch()}>Tentar novamente</Button>
      </div>}
      {!allowed && (
        <p className="mb-4 flex items-center gap-2 rounded-xl border border-border bg-panel px-4 py-3 text-sm text-muted-foreground" data-testid="history-no-permission">
          <Lock className="size-4" /> Você pode consultar o histórico, mas estornos e cancelamentos exigem o PIN de um operador autorizado.
        </p>
      )}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Vendas listadas" value={String(sales.length)} testid="history-count" />
        <Stat label="Pagas" value={brl(paid.reduce((t, o) => t + o.total, 0))} hint={`${paid.length} pedidos`} testid="history-paid-total" />
        <Stat label="Itens vendidos" value={quantitySummary || "0"} testid="history-items-count" />
        <Stat label="Estornado" value={brl(refunded)} testid="history-refunded" accent="text-red-700 dark:text-red-300" />
      </div>
      <Tabs defaultValue="itens">
        <TabsList>
          <TabsTrigger value="itens" data-testid="tab-history-items">Últimos itens</TabsTrigger>
          <TabsTrigger value="vendas" data-testid="tab-history-sales">Vendas</TabsTrigger>
        </TabsList>
        <TabsContent value="itens" className="mt-4">
          <div className="rounded-2xl border border-border bg-panel">
            <Table stacked aria-label="Itens do histórico de vendas">
              <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Produto</TableHead><TableHead className="text-right">Qtd</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>Origem</TableHead><TableHead>Pedido</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {items.slice(0, 300).map(({ o, i }) => (
                  <TableRow key={i.id} className={cn(i.cancelled && "opacity-50")} data-testid={`history-item-${i.id}`}>
                    <TableCell label="Data" className="text-xs text-muted-foreground">{fmtDateTime(o.paid_at ?? o.created_at)}</TableCell>
                    <TableCell label="Produto" className={cn("text-foreground", i.cancelled && "line-through")}>
                      {i.name}{i.cancelled && <span className="block text-xs text-red-700 dark:text-red-300 no-underline">Cancelado: {i.cancel_reason}</span>}
                    </TableCell>
                    <TableCell label="Quantidade" className="text-right font-mono">{formatSaleQuantity(i.qty, i.sale_unit)}</TableCell>
                    <TableCell label="Valor" className="text-right font-mono">{brl(i.qty * i.unit_price)}</TableCell>
                    <TableCell label="Origem" className="text-foreground">{origin(o)}</TableCell>
                    <TableCell label="Pedido"><span className="font-mono">#{o.number}</span> <Badge variant="outline" className={orderBadge(o).cls}>{orderBadge(o).label}</Badge></TableCell>
                    <TableCell className="text-right">
                      {!i.cancelled && o.status !== "cancelado" && (
                        <Button size="xs" variant="outline" onClick={() => setTarget({ kind: "item", order: o, item: i })} data-testid={`history-cancel-item-${i.id}`}>
                          <X className="size-3" /> Cancelar
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {items.length === 0 && <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">Nenhum item encontrado.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
        <TabsContent value="vendas" className="mt-4 grid min-w-0 items-start gap-3 xl:grid-cols-[minmax(14rem,1fr)_minmax(0,2fr)]">
          <section aria-label="Selecionar venda" className="max-h-[45dvh] min-w-0 divide-y divide-border overflow-y-auto rounded border border-border bg-panel">
            {sales.map((order) => (
              <button key={order.id} type="button" aria-pressed={detail?.id === order.id} onClick={() => setSelectedSale(order.id)}
                className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 p-2 text-left hover:bg-muted aria-pressed:bg-primary/15">
                <span className="min-w-0 wrap-anywhere">#{order.number} · {origin(order)}
                  <small className="block text-muted-foreground">{fmtDateTime(order.paid_at ?? order.created_at)}</small>
                </span>
                <span className="text-right">
                  <strong className="block font-mono text-sm tabular-nums">{brl(order.total)}</strong>
                  <Badge variant="outline" className={orderBadge(order).cls}>{orderBadge(order).label}</Badge>
                </span>
              </button>
            ))}
            {sales.length === 0 && <p role="status" className="p-3 text-sm text-muted-foreground">Nenhuma venda para os filtros atuais.</p>}
          </section>
          {detail && <SaleDetails key={detail.id} order={detail} onRequest={setTarget} />}
        </TabsContent>

      </Tabs>
      </div>
      </div>
      </div>
      <ReasonDialog target={target} allowed={allowed} onClose={() => setTarget(null)} />
    </AppShell>
  );
}

function SaleDetails({ order: o, onRequest }: { order: Order; onRequest: (target: Target) => void }) {
  const [settlementOpen, setSettlementOpen] = useState(false);
  return (
    <article className="min-w-0 rounded border border-border bg-panel p-3" data-testid={`history-sale-${o.number}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-foreground">#{o.number} <span className="text-xs text-muted-foreground">· {origin(o)}</span></span>
        <Badge variant="outline" className={orderBadge(o).cls}>{orderBadge(o).label}</Badge>
      </div>
      <p className="text-xs text-muted-foreground">{fmtDateTime(o.paid_at ?? o.created_at)}{o.waiter_name && ` · ${o.waiter_name}`}</p>
      <ul className="mt-2 space-y-0.5 text-sm">
        {o.items.map((i) => (
          <li key={i.id} className={cn("flex justify-between gap-2 wrap-anywhere", i.cancelled && "text-muted-foreground line-through")}>
            <span>{formatSaleQuantity(i.qty, i.sale_unit)} · {i.name}</span><span className="font-mono">{brl(i.qty * i.unit_price)}</span>
          </li>
        ))}
      </ul>
      {o.payments.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{o.payments.map((p) => `${payLabel(p.method, p.brand)} ${brl(p.amount)}`).join(" + ")}</p>}
      {o.refunds.map((r, idx) => (
        <p key={idx} className="text-xs text-red-700 dark:text-red-300">Estorno {brl(r.amount)} · {r.item_name} · {r.reason} ({r.by_name})</p>
      ))}
      {o.status === "cancelado" && o.cancel_reason && <p className="text-xs text-red-700 dark:text-red-300">Motivo: {o.cancel_reason}{o.cancelled_by && ` · por ${o.cancelled_by}`}</p>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <span className="font-mono text-lg text-foreground">{brl(o.total)}</span>
        {o.status === "pago" && (
          <Button size="sm" variant="outline" onClick={() => void printSimpleReceipt(o)} data-testid={`history-receipt-${o.number}`}><Printer className="size-3.5" /> Cupom</Button>
        )}
        {(o.bill_share_id || o.bill_balance_cents != null) && <Button size="sm" variant="outline" onClick={() => setSettlementOpen(true)}>Consultar cotas e estornos</Button>}
        {!o.bill_share_id && o.status !== "cancelado" && o.status !== "em_quitacao" && (
          <Button size="sm" variant="destructive" onClick={() => onRequest({ kind: "order", order: o })} data-testid={`history-refund-order-${o.number}`}>
            <RotateCcw className="size-3.5" /> {o.status === "pago" ? "Estornar venda" : "Cancelar pedido"}
          </Button>
        )}
      </div>
      {settlementOpen && <BillSettlementDialog orderId={o.parent_order_id ?? o.id} onClose={() => setSettlementOpen(false)} />}
    </article>
  );
}

function ReasonDialog({ target, allowed, onClose }: { target: Target | null; allowed: boolean; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [pin, setPin] = useState("");
  const manager_pin = allowed ? undefined : pin;
  const m = useMutation({
    mutationFn: () => target!.kind === "order"
      ? apiPost<Order>(`/orders/${target!.order.id}/cancel`, { reason, manager_pin })
      : apiPost<Order>(`/orders/${target!.order.id}/items/${target!.item.id}/refund`, { reason, manager_pin }),
    onSuccess: () => {
      toast.success(target!.kind === "order" ? `Pedido #${target!.order.number} estornado` : "Item cancelado e valor estornado");
      setReason(""); setPin(""); onClose();
      ["orders-history", "dashboard", "cash", "tables", "table-order", "invoices", "ingredients"].forEach((k) => void queryClient.invalidateQueries({ queryKey: [k] }));
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const value = !target ? 0 : target.kind === "order" ? target.order.total : target.item.qty * target.item.unit_price;
  return (
    <Dialog open={!!target} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="border-white/10 bg-elevated sm:max-w-md" data-testid="refund-dialog">
        <DialogHeader>
          <DialogTitle className="font-heading text-foreground">
            {target?.kind === "order" ? `Estornar venda #${target.order.number}` : `Cancelar ${target?.kind === "item" ? `${formatSaleQuantity(target.item.qty, target.item.sale_unit)} · ${target.item.name}` : ""}`}
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Valor: <span className="font-mono text-foreground">{brl(value)}</span>. Os insumos voltam ao estoque
          {target?.order.status === "pago" ? " e o valor sai do caixa e dos relatórios." : "."}
        </p>
        <Input placeholder="Motivo (obrigatório)" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="refund-reason-input" />
        {!allowed && (
          <Input type="password" inputMode="numeric" maxLength={6} placeholder="PIN do operador autorizado" value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="font-mono" data-testid="refund-manager-pin-input" />
        )}
        <Button variant="destructive" disabled={reason.trim().length < 3 || (!allowed && pin.length < 4) || m.isPending} onClick={() => m.mutate()} data-testid="refund-confirm-button">
          {m.isPending ? "Processando…" : "Confirmar"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
