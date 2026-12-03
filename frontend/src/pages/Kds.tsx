import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Volume2, VolumeX } from "lucide-react";
import AppShell, { useWorkspaceFocus, PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { apiGet, apiPatch } from "@/lib/api";
import { errMsg, fmtTime, minutesSince, SOURCE_COLOR } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import type { KitchenTicket, Station } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useEnvironments } from "@/lib/environments";
import { toast } from "sonner";
import { needsPrintReview, printStatusLabel } from "@/lib/printTicket";
import { summarizeKds } from "@/lib/kds-summary";

const COLUMN_HEADER = {
  novo: "bg-sky-700 text-white",
  preparo: "bg-amber-400 text-slate-950",
  pronto: "bg-emerald-700 text-white",
  entregue: "bg-panel text-foreground",
} satisfies Record<KitchenTicket["status"], string>;

const COLS: { key: KitchenTicket["status"]; label: string; next?: KitchenTicket["status"]; action?: string }[] = [
  { key: "novo", label: "Novos pedidos", next: "preparo", action: "Iniciar preparo" },
  { key: "preparo", label: "Em preparo", next: "pronto", action: "Marcar pronto" },
  { key: "pronto", label: "Pronto / Despachar", next: "entregue", action: "Entregue" },
  { key: "entregue", label: "Entregues" },
];

function beep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination);
    o.frequency.value = 880; g.gain.value = 0.08;
    o.onended = () => { void ctx.close().catch(() => undefined); };
    o.start(); o.stop(ctx.currentTime + 0.25);
  } catch (err) { console.warn("Som de novo pedido bloqueado pelo navegador:", err); }
}

export default function Kds() {
  const { workspaceOnly, focusControl } = useWorkspaceFocus();
  const [station, setStation] = useState<Station | "all">("cozinha");
  const [history, setHistory] = useState(false);
  const [sound, setSound] = useState(true);
  const [onlyLate, setOnlyLate] = useState(false);
  const [phase, setPhase] = useState("all");
  const [oldestFirst, setOldestFirst] = useState(true);
  const [, tick] = useState(0);
  const tickets = useQuery({ queryKey: ["kds"], queryFn: ({ signal }) => apiGet<KitchenTicket[]>("/kds/tickets", signal), refetchInterval: 5000 });
  const delivered = useQuery({
    queryKey: ["kds", "delivered"], queryFn: ({ signal }) => apiGet<KitchenTicket[]>("/kds/tickets?delivered=true", signal),
    enabled: history || phase === "entregue", refetchInterval: 8000,
  });
  const seen = useRef<Set<string> | null>(null);
  const envs = useEnvironments();
  const STATIONS: { key: Station | "all"; label: string }[] = [{ key: "all", label: "Todos os ambientes" }, ...(envs.data ?? []).map((e) => ({ key: e.key, label: e.name }))];

  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 30000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!tickets.data) return;
    const newTickets = tickets.data.filter((ticket) => ticket.status === "novo");
    const ids = new Set(newTickets.map((ticket) => ticket.id));
    if (seen.current) {
      const previous = seen.current;
      const fresh = newTickets.filter((ticket) => !previous.has(ticket.id) &&
        (station === "all" || ticket.items.some((item) => item.station === station)));
      if (fresh.length) { toast.info(`${fresh.length} novo(s) pedido(s) em ${station === "all" ? "todos os ambientes" : (envs.data?.find(e => e.key === station)?.name ?? station)}`); if (sound) beep(); }
    }
    seen.current = ids;
  }, [tickets.data, sound, station, envs.data]);

  const move = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => apiPatch<KitchenTicket>(`/kds/tickets/${id}`, { status }),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["kds"] }); void queryClient.invalidateQueries({ queryKey: ["waiter-ready-tickets"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });

  const { list, waiting, preparing, ready, delayed, critical, oldestWaiting } = summarizeKds(
    tickets.isError ? [] : tickets.data ?? [], station, onlyLate, oldestFirst,
  );

  const historyTickets = delivered.data?.map((ticket) => ({
    ...ticket, items: ticket.items.filter((item) => station === "all" || item.station === station),
  })).filter((ticket) => ticket.items.length) ?? [];
  const columns: typeof COLS = history ? [{ key: "entregue", label: "Entregues recentemente" }] : COLS.filter(column => (phase === "all" ? column.key !== "entregue" : column.key === phase));

  return (
    <AppShell workspaceOnly={workspaceOnly} roles={["cozinha", "garcom", "caixa"]}>
      <PageHeader title="Cozinha e Bar (KDS)" subtitle="Pedidos por ambiente e tempo de preparo" actions={
        <>
          {focusControl}
          <div className="flex flex-wrap gap-1 rounded-xl border border-white/8 p-1">
            {STATIONS.map((s) => (
              <button key={s.key} type="button" onClick={() => setStation(s.key)} data-testid={`kds-station-${s.key}`} aria-pressed={station === s.key}
                className={cn("rounded-lg px-3 py-1.5 text-xs transition-colors duration-150", station === s.key ? "bg-primary text-white" : "text-zinc-400 hover:text-white")}>
                {s.label}
              </button>
            ))}
          </div>
          <Button variant="outline" size="icon" aria-label={sound ? "Silenciar novos pedidos" : "Ativar som de novos pedidos"} onClick={() => setSound(!sound)} data-testid="kds-sound-toggle">{sound ? <Volume2 /> : <VolumeX />}</Button>
        </>
      } />
      <div className="mb-3 flex flex-wrap gap-2" aria-label="Visualização da produção">
        <Button size="sm" variant={history ? "outline" : "default"} aria-pressed={!history} onClick={() => setHistory(false)}>Em andamento</Button>
        <Button size="sm" variant={history ? "default" : "outline"} aria-pressed={history} onClick={() => setHistory(true)}>Histórico de entregas</Button>
        {!history && <label className="flex flex-wrap items-center gap-2 text-sm">Etapa
          <select aria-label="Etapa" className="max-w-full rounded border border-border bg-elevated px-2 py-1" value={phase} onChange={(event) => setPhase(event.target.value)}>
            <option value="all">Todas</option>
            {COLS.filter(column => !onlyLate || column.key !== "entregue").map((column) => <option key={column.key} value={column.key}>{column.label}</option>)}
          </select>
        </label>}
      </div>
      {!history && tickets.isError && <p role="alert" className="py-4 text-sm text-destructive">Não foi possível atualizar os pedidos da produção.</p>}
      {history && delivered.isPending && <p role="status" className="py-4 text-sm text-muted-foreground">Carregando entregas…</p>}
      {history && delivered.isError && <p role="alert" className="py-4 text-sm text-destructive">Não foi possível carregar o histórico de entregas.</p>}
      {!history && <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3 text-sm" data-testid="kds-summary"><span>Novos: <strong>{waiting}</strong></span><span>Em preparo: <strong>{preparing}</strong></span><span>Prontos: <strong>{ready}</strong></span><span>Maior espera: <strong>{oldestWaiting} min</strong></span><span className={delayed ? "font-semibold text-amber-300" : ""}>Atrasados (15min+): <strong>{delayed}</strong></span><span className={critical ? "font-semibold text-red-300" : ""}>Críticos (25min+): <strong>{critical}</strong></span><Button size="sm" variant={onlyLate ? "default" : "outline"} onClick={() => { if (!onlyLate && phase === "entregue") setPhase("all"); setOnlyLate(!onlyLate); }} data-testid="kds-late-filter" aria-pressed={onlyLate}>{onlyLate ? "Mostrar todos" : "Ver atrasados"}</Button><Button size="sm" variant="outline" onClick={() => setOldestFirst((v) => !v)} data-testid="kds-sort-toggle">{oldestFirst ? "Mais antigos primeiro" : "Mais recentes primeiro"}</Button><Button size="sm" variant="outline" onClick={() => void tickets.refetch()}>Atualizar</Button></div>}
      <div className={cn("grid min-w-0 items-start gap-4", !history && "grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]")}>
        {columns.map((c) => {
          const deliveredColumn = c.key === "entregue";
          const col = deliveredColumn ? historyTickets :
            list.filter(ticket => ticket.status === c.key);
          return (
            <section key={c.key} className="min-w-0 overflow-hidden rounded-xl border border-border bg-shell" data-testid={`kds-column-${c.key}`}>
              <h3 className={cn("flex items-center justify-between gap-2 border-b border-border px-3 py-3 text-sm font-semibold", COLUMN_HEADER[c.key])}>
                {c.label} <span className="rounded-full bg-black/15 px-2 py-0.5 font-mono">{col.length}</span>
              </h3>
              <div className="space-y-3 p-3">
                {deliveredColumn && !history && delivered.isError && <p role="alert" className="text-xs text-destructive">Histórico indisponível.</p>}
                {col.map((t) => {
                  const m = minutesSince(t.created_at);
                  const urgent = m > 25 && c.key !== "pronto" && c.key !== "entregue";
                  const mixedStations = station !== "all" && tickets.data?.find((ticket) => ticket.id === t.id)?.items.some((item) => item.station !== station);
                  return (
                    <article key={t.id} data-testid={`kds-ticket-${t.order_number}`}
                      className={cn("rounded-xl border p-3 animate-rise", urgent ? "animate-urgent border-red-400 bg-[#2A1418]" : "border-border bg-panel")}>
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                        <p className="min-w-0 wrap-anywhere font-heading text-lg font-semibold text-foreground">{t.label}</p>
                        <span className={cn("rounded-md px-2 py-0.5 font-mono text-xs", m < 15 ? "bg-emerald-400/15 text-emerald-300" : m <= 25 ? "bg-amber-400/15 text-amber-300" : "bg-red-400/20 text-red-300")}>
                          {deliveredColumn ? `Entregue às ${fmtTime(t.updated_at)}` : `${m}min`}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500">
                        <span className="mr-1 inline-block size-2 rounded-full" style={{ background: SOURCE_COLOR[t.source] }} />
                        #{t.order_number} · {fmtTime(t.created_at)} · {envs.data?.find(e => e.key === t.items[0]?.station)?.name ?? t.items[0]?.station ?? "Produção"}
                      </p>
                      <ul className="mt-2 space-y-1">
                        {t.items.map((i, idx) => {
                          const attempt = t.print_attempts?.find((entry) => entry.station === i.station);
                          const sent = t.printed.includes(i.station);
                          const status = i.print_ticket !== false && (attempt || sent) && printStatusLabel(attempt, sent);
                          const confirmed = attempt?.state === "operator_confirmed";
                          return <li key={idx} className="text-sm wrap-anywhere">
                            <span className="font-mono text-primary">{i.qty}x</span>{" "}
                            <span className={confirmed ? "font-medium text-emerald-300" : "text-foreground"}>{i.name}</span>
                            {status && <span className={cn("ml-2 text-xs", confirmed ? "text-emerald-300" : needsPrintReview(attempt) ? "text-amber-300" : "text-muted-foreground")}>{status}</span>}
                            {i.options?.map((o) => <p key={o} className="ml-6 text-xs font-semibold text-sky-300" data-testid="kds-item-option">▸ {o}</p>)}
                            {i.customer_name && <p className="ml-6 text-xs text-zinc-400">Cliente: {i.customer_name}</p>}
                            {i.notes && <p className="ml-6 rounded bg-amber-400/10 px-1.5 text-xs font-medium text-amber-300">⚠ {i.notes}</p>}
                          </li>;
                        })}
                      </ul>
                      {c.next && (
                        <Button size="sm" className="mt-3 w-full" variant={c.key === "pronto" ? "outline" : "default"} disabled={move.isPending || mixedStations}
                          title={mixedStations ? "Pedido antigo com setores misturados: gerencie em Todos os ambientes" : undefined}
                          onClick={() => move.mutate({ id: t.id, status: c.next! })} data-testid={`kds-advance-${t.order_number}`}>
                          {c.action}
                        </Button>
                      )}
                    </article>
                  );
                })}
                {col.length === 0 && <p className="py-8 text-center text-xs text-zinc-600">Vazio</p>}
              </div>
            </section>
          );
        })}
      </div>
    </AppShell>
  );
}
