import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pause, Play, Printer as PrinterIcon, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import AppShell, { PageHeader } from "@/components/AppShell";
import { Panel } from "./Dashboard";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { ApiError, apiGet, apiPost } from "@/lib/api";
import { envName, useEnvironments } from "@/lib/environments";
import { printError, PrintSetupError } from "@/lib/printError";
import { fmtTime } from "@/lib/format";
import { needsPrintReview, printHtml, printStatusLabel, ticketHtml } from "@/lib/printTicket";
import { isDesktop } from "@/lib/desktop";
import { queryClient } from "@/lib/queryClient";
import type { KitchenTicket, PrintAttempt, Printer, PrintOutcome } from "@/lib/types";
import { useMe } from "@/lib/auth";
import { cn } from "@/lib/utils";

const LS = "print-station-config";
type DeviceCfg = { stations: string[]; auto: boolean };
const loadCfg = (): DeviceCfg => { try { return { stations: [], auto: false, ...JSON.parse(localStorage.getItem(LS) ?? "{}") }; } catch { return { stations: [], auto: false }; } };

export default function Impressao() {
  const envs = useEnvironments();
  const me = useMe();
  const printers = useQuery({ queryKey: ["printers"], queryFn: () => apiGet<Printer[]>("/printers") });
  const [cfg, setCfg] = useState<DeviceCfg>(loadCfg);
  const [log, setLog] = useState<{ id: string; text: string; at: string }[]>([]);
  const busy = useRef(false);
  const [reviewOnly, setReviewOnly] = useState(false);
  const [stationFilter, setStationFilter] = useState("");
  const [ticketFilter, setTicketFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const sending = useRef(new Set<string>());
  const agentStations = useQuery({
    queryKey: ["print-agent-stations"], queryFn: () => apiGet<Record<string, string | null>>("/print/agent-stations"),
    refetchInterval: 8000,
  });
  const usesAgent = (station: string) => Object.hasOwn(agentStations.data ?? {}, station);

  const [preview, setPreview] = useState<{ title: string; html: string; paper: Printer["paper"] }>();
  const autoKeys = cfg.stations.filter((k) => agentStations.isSuccess && !usesAgent(k) && envs.data?.find((e) => e.key === k)?.auto_print !== false && printers.data?.some((p) => p.active && p.purpose === k && (isDesktop() ? !!p.device_name : true)));

  useEffect(() => { localStorage.setItem(LS, JSON.stringify(cfg)); }, [cfg]);

  const queue = useQuery({
    queryKey: ["print-queue", autoKeys.join(",")],
    queryFn: () => apiGet<KitchenTicket[]>(`/print/queue?stations=${encodeURIComponent(autoKeys.join(","))}`),
    enabled: cfg.auto && autoKeys.length > 0, refetchInterval: 4000,
  });
  const recent = useQuery({ queryKey: ["print-recent"], queryFn: () => apiGet<KitchenTicket[]>("/print/recent"), refetchInterval: 8000 });

  const unresolved = useQuery({ queryKey: ["print-unresolved"], queryFn: () => apiGet<KitchenTicket[]>("/print/unresolved"), refetchInterval: 8000 });
  const displayedTickets = new Map([...recent.data ?? [], ...unresolved.data ?? []].map((ticket) => [ticket.id, ticket]));
  const requiresReview = (attempt: PrintAttempt) => attempt.state === "spooler_accepted" || needsPrintReview(attempt);
  const matchingStations = (ticket: KitchenTicket) =>
    [...new Set(ticket.items.filter((item) => item.print_ticket !== false).map((item) => item.station))]
      .filter((station) => {
        const attempt = ticket.print_attempts?.find((entry) => entry.station === station);
        const status = printStatusLabel(attempt, ticket.printed.includes(station));
        return (!stationFilter || stationFilter === station) &&
          (!statusFilter || statusFilter === status) && (!reviewOnly || !!attempt && requiresReview(attempt));
      });
  const visibleTickets = Array.from(displayedTickets.values()).filter((ticket) =>
    (!ticketFilter || `${ticket.label} #${ticket.order_number}`.toLocaleLowerCase("pt-BR").includes(ticketFilter.trim().toLocaleLowerCase("pt-BR"))) &&
    (!dateFilter || new Date(ticket.created_at).toLocaleDateString("sv-SE") === dateFilter) &&
    ((!stationFilter && !statusFilter && !reviewOnly) || matchingStations(ticket).length > 0));

  const printerFor = (station: string) => printers.data?.find((p) => p.active && p.purpose === station);

  const printOne = async (t: KitchenTicket, station: string, automatic = false) => {
    if (!printers.isSuccess) throw new PrintSetupError("A lista de impressoras está indisponível. Atualize a Central.");
    const pr = printerFor(station);
    if (!pr) throw new PrintSetupError(`Cadastre uma impressora ativa para ${envName(envs.data, station)}`);
    if (isDesktop() && !pr.device_name) throw new PrintSetupError(`Selecione a impressora Windows para ${envName(envs.data, station)}`);
    const reprint = t.printed.includes(station);
    const authorization = reprint ? await apiPost<{ copies: number }>(
      `/kds/tickets/${t.id}/reprint-authorization`, { station, printer_id: pr.id },
    ) : undefined;
    const html = ticketHtml(t, station, envName(envs.data, station), pr.paper, reprint);
    let attempt: PrintAttempt | null = null;
    if (!reprint) {
      try {
        attempt = await apiPost<PrintAttempt>(`/kds/tickets/${t.id}/print-attempt`, { station, automatic });
      } catch (error) {
        if (automatic && error instanceof ApiError && error.status === 409) return;
        throw error;
      }
    }
    const result = (outcome: PrintOutcome) => apiPost<KitchenTicket>(
      `/kds/tickets/${t.id}/print-result`, { station, attempt_id: attempt?.id, outcome },
    );
    const desktopPrint = isDesktop();
    try {
      await printHtml(html, authorization?.copies ?? pr.copies, pr);
      if (!desktopPrint && !window.confirm("O ticket saiu corretamente na impressora? Confirme após conferir o papel.")) {
        throw new Error("Resultado indeterminado. Solicite a conferência do administrador.");
      }
    } catch (error) {
      if (attempt) await result("indeterminate").catch(() => undefined);
      throw error;
    }
    const confirmed = attempt ? await result(desktopPrint ? "spooler_accepted" : "operator_confirmed") : t;
    queryClient.setQueriesData<KitchenTicket[]>({ queryKey: ["print-queue"] },
      (tickets) => tickets?.map((ticket) => ticket.id === confirmed.id ? confirmed : ticket));
    setLog((l) => [{ id: `${t.id}-${station}-${Date.now()}`, text: `${envName(envs.data, station)} · ${t.label} (#${t.order_number})${pr ? ` → ${pr.name}` : ""}`, at: new Date().toISOString() }, ...l].slice(0, 30));
  };

  const latest = useRef({ printOne, autoKeys, auto: cfg.auto });
  latest.current = { printOne, autoKeys, auto: cfg.auto };
  useEffect(() => {
    if (!cfg.auto || !queue.isSuccess || !queue.data.length || busy.current) return;
    busy.current = true;
    void (async () => {
      try {
        for (const t of queue.data) {
          const pending = new Set(t.items.filter((item) => item.print_ticket !== false).map((item) => item.station));
          for (const station of pending) {
            const current = latest.current;
            if (!current.auto) return;
            if (current.autoKeys.includes(station) && !t.printed.includes(station)) {
              await current.printOne(t, station, true);
            }
          }
        }
      } catch (err) {
        // A print may have reached the printer even if confirming it to the server failed.
        latest.current.auto = false;
        setCfg((current) => ({ ...current, auto: false }));
        toast.error(printError(err));
        toast.message("Impressão automática pausada. Confira o ticket antes de retomar.");
      } finally {
        busy.current = false;
        void queryClient.invalidateQueries({ queryKey: ["print-recent"] });
      }
    })();
  }, [queue.data, queue.isSuccess, autoKeys.length, cfg.auto]);

  const reviewAttempt = async (ticket: KitchenTicket, attempt: PrintAttempt, printed: boolean) => {
    const question = printed ? "O papel deste setor foi conferido e o ticket está correto?"
      : "O ticket não saiu e não há nenhuma cópia pendente na fila do Windows? Confirmar libera uma nova tentativa.";
    if (!window.confirm(question)) return;
    try {
      await apiPost(`/kds/tickets/${ticket.id}/print-review`, { station: attempt.station, attempt_id: attempt.id, printed });
      void queryClient.invalidateQueries({ queryKey: ["print-queue"] });
      void queryClient.invalidateQueries({ queryKey: ["print-recent"] });
      void queryClient.invalidateQueries({ queryKey: ["print-unresolved"] });
    } catch (error) {
      toast.error(printError(error));
    }
  };

  const toggleAuto = () => {
    const auto = !latest.current.auto;
    latest.current.auto = auto;
    setCfg((current) => ({ ...current, auto }));
  };
  const toggleStation = (k: string) => setCfg((c) => ({ ...c, stations: c.stations.includes(k) ? c.stations.filter((x) => x !== k) : [...c.stations, k] }));

  return (
    <AppShell roles={["caixa", "cozinha", "garcom"]}>
      <PageHeader title="Central de Impressão" subtitle="Acompanhe pedidos, envios e conferências. Setores pareados usam o agente Windows para impressão automática."
        actions={
          <Button onClick={toggleAuto} disabled={!cfg.auto && !autoKeys.length} variant={cfg.auto ? "outline" : "default"} data-testid="print-auto-toggle">
            {cfg.auto ? <><Pause className="size-4" /> Pausar impressão automática</> : <><Play className="size-4" /> Ligar impressão automática</>}
          </Button>
        } />
      <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
        <div className="space-y-4">
          <Panel title="Ambientes impressos neste computador">
            <p role="status" className="mb-2 text-xs text-muted-foreground">
              {agentStations.isError
                ? "Falha ao consultar os agentes na API. Confira a conexão com o servidor e atualize a página."
                : agentStations.isSuccess
                  ? "Consulta de agentes disponível."
                  : "Consultando agentes na API de impressão…"}
            </p>
            <div className="space-y-2">
              {(envs.data ?? []).map((e) => {
                const pr = printerFor(e.key);
                const lastSeen = agentStations.data?.[e.key];
                const seenAt = lastSeen ? Date.parse(lastSeen) : NaN;
                const age = Date.now() - seenAt;
                const agentOnline = agentStations.isSuccess && age >= 0 && age < 30_000;
                return (
                  <label key={e.key} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/5 px-3 py-2.5 transition-colors duration-150 hover:border-primary/40" data-testid={`print-env-${e.key}`}>
                    <Checkbox checked={usesAgent(e.key) || cfg.stations.includes(e.key)} disabled={usesAgent(e.key)} onCheckedChange={() => toggleStation(e.key)} data-testid={`print-env-checkbox-${e.key}`} />
                    <span className="min-w-0 flex-1 basis-32">
                      <span className="block text-sm text-white">{e.name}</span>
                      <span className="block text-[11px] text-zinc-500">{printers.isError ? "Falha ao consultar impressoras (/printers)" : !printers.isSuccess ? "Consultando impressoras…" : pr ? `${pr.name} · ${pr.paper} · ${pr.copies} via(s)` : "Sem impressora cadastrada · impressão automática bloqueada"}</span>
                    </span>
                    {usesAgent(e.key) && <span className="space-y-1">
                      <Badge variant="outline">
                        {agentStations.isError ? "Estado do agente indisponível" : agentOnline ? "Agente conectado" : "Agente sem contato recente"}
                      </Badge>
                      {lastSeen && Number.isFinite(seenAt) && <span className="block text-xs text-muted-foreground">
                        Último contato registrado em <time dateTime={lastSeen}>{new Date(seenAt).toLocaleString("pt-BR")}</time>
                      </span>}
                      {agentStations.isSuccess && !agentOnline && <span className="block text-xs text-amber-300">
                        Confira se o Apollo Print Agent está ativo no Windows e se o perfil aponta para este servidor.
                      </span>}
                    </span>}
                    {!e.auto_print && <Badge variant="outline">Só manual</Badge>}
                  </label>
                );
              })}
            </div>
            <div className={cn("mt-4 flex items-center gap-2 rounded-xl px-3 py-2 text-sm", cfg.auto ? "bg-emerald-400/10 text-emerald-300" : "bg-white/5 text-zinc-400")} data-testid="print-status">
              <span className={cn("size-2 rounded-full", cfg.auto ? "animate-pulse bg-emerald-400" : "bg-zinc-500")} />
              {!cfg.auto && Object.keys(agentStations.data ?? {}).length > 0 ? "Automação local desligada. Os setores pareados são gerenciados pelo agente Windows."
                : !cfg.auto ? "Impressão automática neste dispositivo desligada"
                : agentStations.isError || queue.isError ? "Não foi possível consultar a fila local ou os agentes."
                  : !autoKeys.length ? "Nenhum setor disponível para impressão automática neste dispositivo."
                    : queue.isSuccess ? `Impressão automática neste dispositivo · ${queue.data.length} na fila`
                      : "Consultando fila de impressão deste dispositivo…"}
            </div>
          </Panel>
          <Panel title="Impressão pelo Windows">
            <p className="mb-2 text-xs text-amber-300">Cadastre uma impressora ativa para cada ambiente em Configurações → Impressoras. No Windows, selecione também o nome exato da impressora instalada. Sem essa configuração, a impressão automática fica bloqueada para evitar envio ao dispositivo errado.</p>
            <p className="text-xs leading-relaxed text-zinc-400">
              {isDesktop() ? "Aplicativo Apollo PDV: os tickets saem direto na impressora do Windows escolhida em Configurações → Impressoras, sem janela." : "No navegador, selecione a impressora na janela de impressão e confira o papel antes de confirmar. Use o Apollo PDV para Windows para enviar diretamente à fila configurada."}
            </p>
          </Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Envios recentes nesta sessão">
            <ul className="space-y-1.5" data-testid="print-log">
              {log.map((l) => <li key={l.id} className="flex justify-between text-sm text-zinc-200"><span><PrinterIcon className="mr-2 inline size-3.5 text-primary" />{l.text}</span><span className="font-mono text-xs text-zinc-500">{fmtTime(l.at)}</span></li>)}
              {!log.length && <li className="text-sm text-zinc-500">Nenhum envio registrado neste dispositivo durante a sessão.</li>}
            </ul>
          </Panel>
          <Panel title="Pedidos recentes e tentativas para conferência" actions={
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={reviewOnly} onChange={(event) => setReviewOnly(event.target.checked)} />
              Só pendentes de conferência
            </label>
          }>
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2 text-sm">
                <input aria-label="Mesa ou pedido" placeholder="Mesa ou pedido" value={ticketFilter} onChange={(event) => setTicketFilter(event.target.value)} />
                <select aria-label="Setor" value={stationFilter} onChange={(event) => setStationFilter(event.target.value)}>
                  <option value="">Todos os setores</option>
                  {(envs.data ?? []).map((env) => <option key={env.key} value={env.key}>{env.name}</option>)}
                </select>
                <input type="date" aria-label="Data do pedido" value={dateFilter} onChange={(event) => setDateFilter(event.target.value)} />
                <select aria-label="Situação" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                  <option value="">Todas as situações</option>
                  {["Aguardando impressão", "Em processamento", "Aceito pelo spooler", "Conferido no papel", "Conferência necessária", "Envio registrado"].map((status) =>
                    <option key={status}>{status}</option>)}
                </select>
              </div>
              {(recent.isError || unresolved.isError) && <p role="status" className="text-sm text-amber-300">Falha ao atualizar {recent.isError ? "pedidos recentes (/print/recent)" : "pendências (/print/unresolved)"}.</p>}
              {recent.isSuccess && unresolved.isSuccess && visibleTickets.length === 0 && <p role="status" className="text-sm text-muted-foreground">{reviewOnly ? "Nenhum ticket pendente de conferência." : "Nenhum ticket recente."}</p>}
              {visibleTickets.map((t) => {
                const stations = matchingStations(t);
                return (
                  <div key={t.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/5 px-3 py-2" data-testid={`print-recent-${t.order_number}`}>
                    <span className="min-w-0 flex-1 basis-40 text-sm wrap-anywhere text-foreground">{t.label} <span className="font-mono text-xs text-zinc-500">#{t.order_number} · {fmtTime(t.created_at)}</span></span>
                    {t.cancelled_at && <Badge variant="outline">Cancelado ou estornado</Badge>}
                    {stations.map((s) => {
                      const attempt = t.print_attempts?.find((entry) => entry.station === s);
                      const needsReview = needsPrintReview(attempt);
                      const awaitingPaper = attempt?.state === "spooler_accepted";
                      const status = printStatusLabel(attempt, t.printed.includes(s));
                      return (
                        <div key={s} className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline">{envName(envs.data, s)} · {status}</Badge>
                          <Button size="xs" variant="outline" onClick={() => {
                            const paper = printerFor(s)?.paper ?? "80mm";
                            const title = envName(envs.data, s);
                            setPreview({ title, paper, html: ticketHtml(t, s, title, paper, t.printed.includes(s)) });
                          }}>Prévia térmica</Button>
                          {(needsReview || awaitingPaper) && attempt && me.data?.role === "admin" && (
                            <>
                              <Button size="xs" variant="outline" onClick={() => void reviewAttempt(t, attempt, true)}>Confirmar saída</Button>
                              <Button size="xs" variant="outline" onClick={() => void reviewAttempt(t, attempt, false)}>Liberar tentativa</Button>
                            </>
                          )}
                          {!t.cancelled_at && !awaitingPaper && (t.printed.includes(s) || (!attempt && t.status !== "entregue")) && (
                            <Button size="xs" variant={t.printed.includes(s) ? "outline" : "default"}
                              disabled={!printers.isSuccess || !printerFor(s) || (isDesktop() && !printerFor(s)?.device_name)}
                              title={!printerFor(s) ? "Confira o cadastro em Configurações → Impressoras" : undefined}
                              onClick={() => {
                                const key = `${t.id}:${s}`;
                                if (sending.current.has(key)) return;
                                const copies = printerFor(s)?.copies;
                                if (t.printed.includes(s) && copies && !window.confirm(
                                  `Reimprimir ${copies} via(s)? Se houver diálogo, deixe a quantidade de cópias do driver em 1.`,
                                )) return;
                                sending.current.add(key);
                                void printOne(t, s).catch((error: unknown) => toast.error(printError(error))).finally(() => {
                                  sending.current.delete(key);
                                  void queryClient.invalidateQueries({ queryKey: ["print-recent"] });
                                });
                              }}
                              data-testid={`print-reprint-${t.order_number}-${s}`}>
                              <RotateCcw className="size-3" /> {t.printed.includes(s) ? "Reimprimir" : "Imprimir"}
                            </Button>
                          )}
                        </div>
                      );
                    })}
                    {!stations.length && <span className="text-xs text-zinc-500">sem itens para imprimir</span>}
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      </div>
      <Dialog open={!!preview} onOpenChange={(open) => { if (!open) setPreview(undefined); }}>
        <DialogContent className="grid max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)] gap-2 overflow-hidden border-border bg-panel sm:max-w-2xl">
          <DialogTitle className="pr-8">Prévia térmica · {preview?.title} · {preview?.paper}</DialogTitle>
          {preview && <iframe title="Visualização do ticket" sandbox="" srcDoc={preview.html}
            className="h-[min(58dvh,28rem)] w-full rounded border border-border bg-white" />}
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
