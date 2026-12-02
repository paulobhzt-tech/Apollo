import BillAlertsPanel from "@/components/BillAlerts";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useMe } from "@/lib/auth";
import { apiPut } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import AppShell, { PageHeader, Stat } from "@/components/AppShell";
import { apiGet } from "@/lib/api";
import { brl, minutesSince } from "@/lib/format";
import type { CashSession, Dashboard as D, KitchenTicket, Table } from "@/lib/types";

export const CHART_COLORS = ["var(--primary)", "#2196F3", "#16A34A", "#A16207", "#A78BFA", "#F472B6", "#94A3B8"];
export const tooltipStyle = { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--popover-foreground)" };


type Executive = {
  revenue: number; paid_orders: number; average_ticket: number; recorded_expenses: number;
  recorded_cmv: number; indicative_balance: number; critical_stock_count: number;
  active_employees: number; alerts: { severity: string; title: string; detail: string }[];
  note: string;
};
function ExecutivePanel() {
  const [days, setDays] = useState(30);
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - days + 1);
  const fmt = (d: Date) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  const q = useQuery({ queryKey: ["executive-report", days], queryFn: () => apiGet<Executive>(`/reports/executive?start=${fmt(start)}&end=${fmt(end)}`), refetchInterval: 60000 });
  return <section className="min-w-0 space-y-3" data-testid="executive-panel">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-semibold">Resumo do período</h2>
      <div className="flex gap-2"><button className="rounded-lg border border-white/20 px-3 py-1 text-sm" onClick={() => setDays(7)} aria-pressed={days === 7}>7 dias</button><button className="rounded-lg border border-white/20 px-3 py-1 text-sm" onClick={() => setDays(30)} aria-pressed={days === 30}>30 dias</button></div>
    </div>
    {q.isError && <p role="alert" className="text-red-400">Não foi possível carregar o resumo executivo.</p>}
    {q.data && <>
      <dl className="divide-y divide-border rounded-xl border border-border bg-panel px-3">
        {[
          ["executive-metric-1", "Faturamento do período", brl(q.data.revenue)],
          ["executive-metric-2", "Saldo indicativo", brl(q.data.indicative_balance)],
          ["executive-metric-3", "Despesas lançadas", brl(q.data.recorded_expenses)],
          ["executive-metric-4", "CMV registrado", brl(q.data.recorded_cmv)],
          ["executive-metric-5", "Pedidos pagos", String(q.data.paid_orders)],
          ["executive-metric-6", "Ticket médio", brl(q.data.average_ticket)],
          ["executive-metric-7", "Estoque crítico", String(q.data.critical_stock_count)],
          ["executive-metric-8", "Funcionários ativos", String(q.data.active_employees)],
        ].map(([key, label, value]) => (
          <div key={key} className="flex items-baseline justify-between gap-3 py-2 text-sm">
            <dt className="text-muted-foreground">{label}</dt>
            <dd data-testid={key} className="text-right font-mono tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <Panel title="Alertas gerenciais"><ul className="space-y-2 text-sm">{q.data.alerts.map((a, i) => <li key={i} className="rounded-lg border border-white/10 p-3"><strong>{a.title}</strong><p className="text-zinc-400">{a.detail}</p></li>)}{!q.data.alerts.length && <li className="text-zinc-400">Nenhum alerta nas verificações disponíveis.</li>}</ul></Panel>
      <p className="text-xs text-zinc-400">{q.data.note}</p>
    </>}
  </section>;
}

type DailyPerformance = { revenue: number; previous_revenue: number; revenue_change_pct: number | null; estimated_gross_contribution: number; recorded_cmv: number; goal: number; goal_pct: number | null; remaining: number; note: string };
function DailyGoalPanel() {
  const { data: me } = useMe();
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const q = useQuery({ queryKey: ["daily-performance"], queryFn: () => apiGet<DailyPerformance>("/reports/daily-performance"), refetchInterval: 20000 });
  const save = useMutation({
    mutationFn: (value: number) => apiPut<{ amount: number }>("/reports/daily-goal", { amount: value }),
    onSuccess: () => { setEditing(false); toast.success("Meta diária atualizada"); void queryClient.invalidateQueries({ queryKey: ["daily-performance"] }); },
    onError: () => toast.error("Não foi possível salvar a meta diária"),
  });
  const d = q.data;
  return <section className="min-w-0 space-y-3" data-testid="daily-goal-panel">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-semibold">Meta e desempenho de hoje</h2>
      {me?.role === "admin" && <button className="rounded-lg border border-white/20 px-3 py-1.5 text-sm" onClick={() => { setAmount(String(d?.goal ?? 0)); setEditing(!editing); }}>{editing ? "Cancelar" : "Configurar meta"}</button>}
    </div>
    {editing && <form className="flex flex-wrap items-center gap-2" onSubmit={e => { e.preventDefault(); const value = Number(amount.replace(",", ".")); if (Number.isFinite(value) && value >= 0 && value <= 100000000) save.mutate(value); }}>
      <label htmlFor="daily-goal-input" className="text-sm">Meta diária (R$)</label>
      <input id="daily-goal-input" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} className="w-40 rounded-md border border-white/20 bg-panel px-3 py-2" />
      <button type="submit" disabled={save.isPending || amount.trim() === "" || !Number.isFinite(Number(amount.replace(",", "."))) || Number(amount.replace(",", ".")) < 0} className="rounded-md bg-primary px-4 py-2 text-sm text-white">Salvar</button>
    </form>}
    {q.isError && <p role="alert" className="text-sm text-red-400">Não foi possível carregar as metas.</p>}
    {d && <>
      <div className="grid grid-cols-2 gap-2">
        <Stat testid="daily-goal-value" label="Meta diária" value={d.goal > 0 ? brl(d.goal) : "Não definida"} />
        <Stat testid="daily-goal-progress" label="Meta atingida" value={d.goal_pct === null ? "—" : d.goal_pct.toFixed(1) + "%"} hint={d.goal > 0 ? `Faltam ${brl(d.remaining)}` : "Configure uma meta"} />
        <Stat testid="daily-revenue-change" label="Variação ante ontem" value={d.revenue_change_pct === null ? "Sem base" : `${d.revenue_change_pct > 0 ? "+" : ""}${d.revenue_change_pct.toFixed(1)}%`} hint={`Ontem: ${brl(d.previous_revenue)}`} />
        <Stat testid="daily-gross-contribution" label="Contribuição bruta estimada" value={brl(d.estimated_gross_contribution)} hint={`CMV registrado: ${brl(d.recorded_cmv)}`} />
      </div>
      {d.goal > 0 && <div className="h-3 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Progresso da meta diária" aria-valuenow={Math.min(100, d.goal_pct ?? 0)} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, d.goal_pct ?? 0)}%` }} /></div>}
      <p className="text-xs text-zinc-400">{d.note}</p>
    </>}
  </section>;
}

const tableStatus: Record<Table["status"], string> = {
  livre: "Livre",
  ocupada: "Ocupada",
  conta: "Aguardando pagamento",
  reservada: "Reservada",
};

function DashboardTables() {
  const { data, isError } = useQuery({
    queryKey: ["tables"],
    queryFn: () => apiGet<Table[]>("/tables"),
    refetchInterval: 20_000,
  });
  const ordered = [...(data ?? [])].sort((a, b) => Number(Boolean(b.order_id)) - Number(Boolean(a.order_id)) || a.number - b.number);
  return (
    <Panel title="Mesas e comandas" actions={<Link to="/mesas" className="text-xs font-semibold text-primary">Ver todas</Link>}>
      {isError ? <p role="alert" className="text-sm text-destructive">Não foi possível atualizar o atendimento.</p> :
        !data ? <p role="status" className="text-sm text-muted-foreground">Carregando atendimento…</p> :
        ordered.length === 0 ? <Empty text="Nenhuma mesa ou comanda cadastrada." /> :
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] gap-2" data-testid="dashboard-active-tables">
          {ordered.slice(0, 12).map(table => (
            <li key={table.id} className="min-w-0">
              <Link to={`/mesas?tipo=${table.kind}&numero=${table.number}`}
                className="grid h-full min-w-0 gap-1 rounded border border-border bg-muted p-2 text-sm hover:border-primary focus-visible:outline-2 focus-visible:outline-ring">
                <strong className="wrap-anywhere">{table.kind === "mesa" ? "Mesa" : "Comanda"} {table.number}{table.name && ` · ${table.name}`}</strong>
                <span className={table.status === "livre" ? "text-xs text-emerald-700 dark:text-emerald-300" : "text-xs text-primary"}>
                  {table.call === "garcom" ? "Chamou o garçom" : tableStatus[table.status]}
                </span>
                {table.order_id && <span className="font-mono tabular-nums">{brl(table.total)}</span>}
              </Link>
            </li>
          ))}
        </ul>}
    </Panel>
  );
}

function DashboardQueue() {
  const tickets = useQuery({ queryKey: ["kds"], queryFn: () => apiGet<KitchenTicket[]>("/kds/tickets"), refetchInterval: 20_000 });
  const active = tickets.data?.filter(ticket => !ticket.cancelled_at && ticket.status !== "entregue");
  const labels = { novo: "Novo", preparo: "Em preparo", pronto: "Pronto", entregue: "Entregue" };
  return <Panel title="Pedidos em andamento" actions={<Link to="/cozinha" className="text-xs font-semibold text-primary">Ver cozinha</Link>}>
    {tickets.isError ? <p role="alert" className="text-sm text-destructive">Não foi possível atualizar a fila.</p> :
      !active ? <p role="status" className="text-sm text-muted-foreground">Carregando os pedidos…</p> :
      active.length === 0 ? <Empty text="Nenhum pedido na fila." /> :
      <ul className="divide-y divide-border">{active.slice(0, 6).map(ticket => <li key={ticket.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
        <span className="min-w-0 wrap-anywhere">{ticket.label} · #{ticket.order_number}</span>
        <span className="text-xs text-muted-foreground">{labels[ticket.status]} · {minutesSince(ticket.created_at)} min</span>
      </li>)}</ul>}
  </Panel>;
}

function DashboardRegister() {
  const cash = useQuery({ queryKey: ["cash", "current"], queryFn: () => apiGet<CashSession | null>("/cash/current"), refetchInterval: 20_000 });
  return <Panel title="Caixa do operador" actions={<Link to="/caixa" className="text-xs font-semibold text-primary">Movimentar caixa</Link>}>
    {cash.isError ? <p role="alert" className="text-sm text-destructive">Não foi possível consultar o caixa.</p> :
      cash.isPending ? <p role="status" className="text-sm text-muted-foreground">Consultando o caixa…</p> :
      !cash.data ? <Empty text="Caixa fechado." /> :
      <dl className="space-y-2 text-sm">
        <div className="flex flex-wrap justify-between gap-1"><dt>Operador</dt><dd>{cash.data.opened_by_name}</dd></div>
        <div className="flex flex-wrap justify-between gap-1"><dt>Abertura</dt><dd>{brl(cash.data.opening_amount)}</dd></div>
        <div className="flex flex-wrap justify-between gap-1"><dt>Vendas no turno</dt><dd>{brl(cash.data.sales_total)}</dd></div>
      </dl>}
  </Panel>;
}

export default function Dashboard() {
  const { data, isError } = useQuery({ queryKey: ["dashboard"], queryFn: () => apiGet<D>("/reports/dashboard"), refetchInterval: 20000 });
  const d = isError ? undefined : data;
  return (
    <AppShell roles={["caixa"]}>
      <PageHeader title="Painel de Comando" subtitle={d ? `Movimento de hoje · ${d.date.split("-").reverse().join("/")}` : "Movimento de hoje"}
        actions={<Link to="/pdv" className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white" data-testid="dashboard-go-pdv">Abrir PDV</Link>} />
      {d && !d.cash_open && (
        <Link to="/caixa" data-testid="dashboard-cash-closed-alert" className="mb-4 flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
          <AlertTriangle className="size-4" /> O caixa está fechado. Abra o caixa para registrar vendas. <ArrowRight className="ml-auto size-4" />
        </Link>
      )}
      {isError && <p role="alert" className="mb-3 text-sm text-destructive">Não foi possível carregar o movimento de hoje.</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Link to="/financeiro" aria-label="Consultar faturamento no Financeiro" className="min-w-0 rounded focus-visible:outline-2 focus-visible:outline-ring [&>div]:h-full hover:[&>div]:border-primary"><Stat label="Faturamento hoje" value={brl(d?.revenue_today ?? 0)} testid="stat-revenue" accent="text-primary" /></Link>
        <Link to="/vendas" aria-label="Consultar pedidos pagos no Histórico de Vendas" className="min-w-0 rounded focus-visible:outline-2 focus-visible:outline-ring [&>div]:h-full hover:[&>div]:border-primary"><Stat label="Pedidos pagos" value={String(d?.orders_today ?? 0)} hint={`Ticket médio ${brl(d?.avg_ticket ?? 0)}`} testid="stat-orders" /></Link>
        <Link to="/mesas" aria-label="Abrir mesas e comandas" className="min-w-0 rounded focus-visible:outline-2 focus-visible:outline-ring [&>div]:h-full hover:[&>div]:border-primary"><Stat label="Mesas ocupadas" value={`${d?.open_tables ?? 0}/${d?.total_tables ?? 0}`} testid="stat-tables" /></Link>
        <Link to="/cozinha" aria-label="Abrir painel da cozinha" className="min-w-0 rounded focus-visible:outline-2 focus-visible:outline-ring [&>div]:h-full hover:[&>div]:border-primary"><Stat label="Na cozinha" value={String(d?.kitchen_pending ?? 0)} hint={`${d?.delivery_pending ?? 0} delivery aguardando aceite`} testid="stat-kitchen" /></Link>
      </div>

      <section aria-label="Atendimento e caixa" className="mt-4 grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <DashboardTables />
        <DashboardQueue />
        <DashboardRegister />
      </section>

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-label="Movimento e vendas" className="grid min-w-0 gap-3 md:grid-cols-2">
          <Panel title="Faturamento últimos 7 dias" className="md:col-span-2">
            <ResponsiveContainer width="100%" height={210}>
              <AreaChart data={d?.last7 ?? []}>
                <defs>
                  <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="name" stroke="#71717a" fontSize={12} />
                <YAxis stroke="#71717a" fontSize={12} width={60} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => brl(v)} />
                <Area type="monotone" dataKey="value" stroke="var(--primary)" strokeWidth={2} fill="url(#g1)" />
              </AreaChart>
            </ResponsiveContainer>
          </Panel>
          <Panel title="Meios de pagamento (hoje)">
            {d && d.by_payment.length ? (
              <ResponsiveContainer width="100%" height={210}>
                <PieChart>
                  <Pie data={d.by_payment} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={3}>
                    {d.by_payment.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => brl(v)} />
                </PieChart>
              </ResponsiveContainer>
            ) : <Empty />}
          </Panel>
          <Panel title="Canais de venda (hoje)">
            <ul className="space-y-2">
              {(d?.by_channel ?? []).map((c) => (
                <li key={c.name} className="flex justify-between text-sm"><span className="text-zinc-300">{c.name}</span><span className="font-mono">{brl(c.value)}</span></li>
              ))}
              {d && d.by_channel.length === 0 && <Empty />}
            </ul>
          </Panel>
          <Panel title="Vendas por hora (hoje)" className="md:col-span-2">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={d?.sales_by_hour ?? []}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="name" stroke="#71717a" fontSize={11} />
                <YAxis stroke="#71717a" fontSize={11} width={60} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => brl(v)} />
                <Bar dataKey="value" fill="#38BDF8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </Panel>
          <Panel title="Mais vendidos (hoje)" className="md:col-span-2">
            <ul className="divide-y divide-white/5">
              {(d?.top_products ?? []).map((p, i) => (
                <li key={p.name} className="flex items-center gap-3 py-2 text-sm">
                  <span className="font-mono text-zinc-500">{String(i + 1).padStart(2, "0")}</span>
                  <span className="flex-1 text-zinc-200">{p.name}</span>
                  <span className="font-mono text-zinc-400">{p.qty}x</span>
                  <span className="w-28 text-right font-mono text-white">{brl(p.revenue)}</span>
                </li>
              ))}
              {d && d.top_products.length === 0 && <Empty />}
            </ul>
          </Panel>
        </section>
        <section aria-label="Operação, metas e alertas" className="grid min-w-0 gap-3">
          <DailyGoalPanel />
          <Panel title="Estoque crítico">
            <ul className="space-y-2" data-testid="dashboard-low-stock">
              {(d?.low_stock ?? []).map((i) => (
                <li key={i.id} className="flex items-center justify-between rounded-lg bg-red-500/5 px-3 py-2 text-sm">
                  <span className="text-zinc-200">{i.name}</span>
                  <span className="font-mono text-red-300">{i.stock.toFixed(2)} {i.unit}</span>
                </li>
              ))}
              {d && d.low_stock.length === 0 && <p className="text-sm text-zinc-500">Nenhum insumo abaixo do mínimo.</p>}
            </ul>
          </Panel>
          <ExecutivePanel />
        </section>
      </div>
      <div className="mt-4">
        <BillAlertsPanel />
      </div>
    </AppShell>
  );
}

export function Panel({ title, children, className = "", actions, id }: { title: string; children: React.ReactNode; className?: string; actions?: React.ReactNode; id?: string }) {
  return (
    <section id={id} tabIndex={id ? -1 : undefined} aria-label={id ? title : undefined} className={`min-w-0 rounded-lg border border-border bg-panel p-3 focus-visible:outline-2 focus-visible:outline-ring ${className}`}>
      <div className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <h3 className="min-w-0 text-sm font-semibold wrap-anywhere text-foreground">{title}</h3>
        {actions}
      </div>
      {children}
    </section>
  );
}

export const Empty = ({ text = "Sem dados ainda." }: { text?: string }) => <p className="py-6 text-center text-sm text-zinc-500">{text}</p>;
