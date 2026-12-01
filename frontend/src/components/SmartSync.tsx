import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { desktop } from "@/lib/desktop";
import { errMsg, fmtDateTime } from "@/lib/format";
import { contextToken, type QueueContext } from "@/lib/queue-context";
import { withRequestTimeout } from "@/lib/request-timeout";

const labels: Record<string, string> = {
  pending: "Aguardando autorização", authorized: "Autorizado", revoked: "Dispositivo bloqueado",
  online: "Online", unstable: "Conexão instável", offline: "Offline", unknown: "Desconhecido", blocked: "Bloqueado",
  open: "Aguardando conciliação", reviewed: "Revisada", retain: "Preservada", confirmed: "Recibo conferido",
};
const backupLabels: Record<string, string> = {
  unconfigured: "Sem destino configurado", waiting: "Aguardando primeira cópia", running: "Em execução",
  verified: "Cópia verificada", failed: "Falha", overdue: "Atrasado", unavailable: "Consulta indisponível",
};
const alertLabels: Record<string, string> = {
  contact: "Contato atrasado", backlog: "Fila acima do limite",
  print: "Resultado de impressão indeterminado", backup: "Verificação do backup necessária",
};
type Event = { action: string; actor_id: string; at: string };
type Device = {id: string; name: string; kind: string; status: string; build?: string; version?: string;
  last_operator_id?: string; connection?: string; last_seen_at?: string; last_confirmed_at?: string;
  observation?: {pending: number; review: number; sending: boolean}; events?: Event[]};
type Review = {id: string; reference: string; kind: string; reason: string; operator_id: string; device_id: string | null;
  status: string; at: string; events: Event[]};
type Policy = {enforced: boolean; interval_seconds: number; unstable_seconds: number; disconnected_seconds: number; backlog_threshold: number};
type PrintAgent = {id: string; name: string; station: string; active: boolean; last_seen?: string; last_outcome?: string; last_outcome_at?: string;
  runtime?: { protocol_version?: number; powershell_version?: string }};
type Dashboard = {last_restore?: string;
  receipts: {reference: string; kind: string; actor_id: string; confirmed_at: string}[];
  alerts: {kind: string; source: string; at?: string}[];
  backup?: { status: string; latest?: { at: string }; last_restore?: { at: string; duration_seconds: number } }; print_agents: PrintAgent[]; total_devices: number; database: string; policy: Policy; devices: Device[]; reviews: Review[]};
type Contact = {contact_at: string; confirmed_at?: string; interval_seconds: number; device_status: string};

export function useSmartContact(context: QueueContext | null, open: boolean, offline: boolean, pending: number, review: number, sending: boolean) {
  const key = context ? contextToken(context) : null;
  const device = useQuery({
    queryKey: ["smart-device", key],
    queryFn: () => apiGet<{ device: Device | null }>("/smart-sync/device"),
    enabled: !!key && !offline,
    retry: false,
    staleTime: 30000,
  });
  const contact = useQuery({
    queryKey: ["smart-contact", key],
    queryFn: () => withRequestTimeout(signal => apiPost<Contact>("/smart-sync/heartbeat", { pending, review, sending }, signal), 8000),
    enabled: !!key && !offline && (open || !!device.data?.device),
    retry: false,
    refetchInterval: query => (query.state.data?.interval_seconds ?? 30) * 1000,
    refetchIntervalInBackground: false,
  });
  const health = useQuery({
    queryKey: ["smart-ready"],
    queryFn: () => withRequestTimeout(signal => apiGet<{ status: string }>("/health/ready", signal), 4000),
    enabled: !!key && !offline, retry: false, refetchInterval: 30000,
  });
  return { device, contact, health };
}

export function RegisterSmartDevice({ device, refresh }: { device?: Device | null; refresh: () => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState(desktop() ? "windows" : "web");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const manifest = await fetch("/build-integrity.json").then(result => result.json()).catch(() => null);
      await apiPost("/smart-sync/device", { name, kind, build: manifest?.commit, version: desktop()?.version ?? manifest?.version });
      refresh();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }
  if (device && device.status !== "revoked") return <p className="text-sm">{device.name} · {labels[device.status]}</p>;
  return <form className="space-y-2" onSubmit={event => void submit(event)}>
    {device?.status === "revoked" && <p role="status">Dispositivo bloqueado. Solicite a autorização de um substituto.</p>}
    <label htmlFor="smart-device-name" className="text-sm">Nome do dispositivo</label>
    <Input id="smart-device-name" value={name} onChange={event => setName(event.target.value)} required maxLength={60} />
    <label className="flex flex-wrap items-center gap-2 text-sm">Tipo
      <select className="rounded border bg-panel p-1" value={kind} onChange={event => setKind(event.target.value)}>
        <option value="web">Navegador</option><option value="windows">Aplicativo Windows</option><option value="pwa">PWA</option>
        <option value="android">Android</option><option value="ios">iPhone</option><option value="tablet">Tablet</option>
      </select>
    </label>
    <Button size="sm" type="submit" disabled={busy || !name.trim()}>Solicitar autorização do dispositivo</Button>
    {error && <p role="alert" className="text-sm">{error}</p>}
  </form>;
}

export function SmartSyncDashboard() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const q = useQuery({queryKey: ["smart-dashboard"], queryFn: () => apiGet<Dashboard>("/smart-sync/dashboard"),
    enabled: open, retry: false, refetchInterval: open ? 30000 : false});
  async function update(path: string, payload: unknown) {
    setBusy(true);
    setError("");
    try { await apiPut(path, payload); await q.refetch(); }
    catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }
  const data = q.data;
  const [onlyPending, setOnlyPending] = useState(false);
  const visibleDevices = (data?.devices ?? []).filter((device) =>
    !onlyPending || device.status === "pending" || (device.observation?.pending ?? 0) > 0 || (device.observation?.review ?? 0) > 0);
  return <details className="rounded-xl border border-border bg-panel p-4" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">Central Apollo Smart Sync</summary>
    {open && <div className="mt-3 space-y-4">
      {q.isFetching && !data && <p>Consultando o servidor…</p>}
      {(q.isError || error) && <p role="alert">{error || errMsg(q.error)}</p>}
      {data && <>
        <p className="text-sm">{data.total_devices} cadastrados · {data.devices.filter(device => device.connection === "online").length} online
          · {data.devices.filter(device => device.connection === "offline").length} offline · Banco acessível nesta consulta</p>
        <p className="text-xs text-muted-foreground">Pendências informadas pelos dispositivos. Consulte a data do último contato antes de agir.</p>
        <PolicyForm key={JSON.stringify(data.policy)} policy={data.policy} busy={busy}
          save={value => void update("/smart-sync/policy", value)} />
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <input type="checkbox" checked={onlyPending} onChange={(event) => setOnlyPending(event.target.checked)} />
          Mostrar só dispositivos com pendências
        </label>
        {!visibleDevices.length && <p role="status" className="text-sm text-muted-foreground">{onlyPending ? "Nenhum dispositivo com pendências." : "Nenhum dispositivo cadastrado."}</p>}
        <div className="grid gap-2 md:grid-cols-2">
          {visibleDevices.map(device => <article key={device.id} className="space-y-2 rounded border border-border p-3 text-sm">
            <h3 className="break-words font-medium">{device.name} · {labels[device.status]}</h3>
            <p>{device.kind} · {labels[device.connection ?? "unknown"]} · {device.observation?.pending ?? 0} pendências
              {device.observation?.pending !== undefined && device.observation.pending >= data.policy.backlog_threshold && " · Fila acima do limite"}</p>
            <p>Revisão: {device.observation?.review ?? 0} · Operador: {device.last_operator_id ?? "Indisponível"}</p>
            <p>Contato: {fmtDateTime(device.last_seen_at ?? null)} · Confirmação: {fmtDateTime(device.last_confirmed_at ?? null)}</p>
            <p className="break-all">Versão {device.version ?? "indisponível"} · Build {device.build ?? "indisponível"}</p>
            {device.status === "pending" && <Button size="sm" disabled={busy} onClick={() => void update(`/smart-sync/devices/${device.id}`, { status: "authorized" })}>Autorizar</Button>}
            {device.status !== "revoked" && <>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => {
                const name = window.prompt("Nome do dispositivo", device.name)?.trim();
                if (name) void update(`/smart-sync/devices/${device.id}`, { name });
              }}>Renomear</Button>
              <Button size="sm" variant="destructive" disabled={busy} onClick={() => {
                if (window.confirm("Revogar as operações deste dispositivo?")) void update(`/smart-sync/devices/${device.id}`, { status: "revoked" });
              }}>Revogar</Button>
            </>}
            <History events={device.events ?? []} />
          </article>)}
        </div>
        {data.last_restore && <p role="status" className="text-sm">Restauração detectada em {fmtDateTime(data.last_restore)}. Recibos ausentes exigem revisão.</p>}
        {data.backup && <section className="space-y-1">
          <h3 className="font-medium">Backup externo</h3>
          <p className="text-sm">{backupLabels[data.backup.status] ?? data.backup.status}
            {data.backup.latest && ` · Última cópia verificada em ${fmtDateTime(data.backup.latest.at)}`}
            {data.backup.last_restore && ` · Restauração de teste: ${data.backup.last_restore.duration_seconds} s em ${fmtDateTime(data.backup.last_restore.at)}`}</p>
        </section>}
        {data.alerts.length > 0 && <section className="space-y-1">
          <h3 className="font-medium">Alertas de sincronização</h3>
          {data.alerts.map(alert => <p key={`${alert.kind}-${alert.source}-${alert.at}`} className="text-sm">
            {alert.source} · {alertLabels[alert.kind]} · {fmtDateTime(alert.at ?? null)}
          </p>)}
        </section>}
        <section className="space-y-1">
          <h3 className="font-medium">Recibos transacionais recentes</h3>
          {data.receipts.length === 0 && <p className="text-sm">Nenhum recibo no período exibido.</p>}
          {data.receipts.map(receipt => <p key={`${receipt.actor_id}-${receipt.reference}`} className="break-all text-sm">
            {receipt.kind} · {receipt.reference} · {receipt.actor_id} · {fmtDateTime(receipt.confirmed_at)}
          </p>)}
        </section>
        {data.print_agents.length > 0 && <section className="space-y-2">
          <h3 className="font-medium">Apollo Print Bridge</h3>
          {data.print_agents.map(agent => <p key={agent.id} className="break-words text-sm">
            {agent.name} · {agent.station} · {agent.active ? "Autorizado" : "Revogado"} · Contato {fmtDateTime(agent.last_seen ?? null)}
            {agent.runtime?.powershell_version && ` · PowerShell ${agent.runtime.powershell_version} informado pelo agente`}
            {agent.last_outcome && ` · ${agent.last_outcome === "spooler_accepted" ? "Aceito pelo spooler; confirme no papel" : "Resultado indeterminado; revisar"} ${fmtDateTime(agent.last_outcome_at ?? null)}`}
          </p>)}
        </section>}
        <section className="space-y-2">
          <h3 className="font-medium">Conciliação de operações</h3>
          {!data.reviews.length && <p className="text-sm">Nenhuma solicitação de conciliação.</p>}
          {data.reviews.map(entry => <article key={entry.id} className="space-y-2 rounded border border-border p-3 text-sm">
            <p className="break-all">{entry.reference} · {entry.kind} · {labels[entry.status]}</p>
            <p>Motivo: {entry.reason} · Operador: {entry.operator_id} · {fmtDateTime(entry.at)}</p>
            {entry.status === "open" && <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void update(`/smart-sync/reviews/${entry.id}`, { decision: "retain" })}>Manter pendente</Button>
              {(entry.kind === "operation" || entry.kind === "sale") &&
                <Button size="sm" variant="outline" disabled={busy} onClick={() =>
                  void update(`/smart-sync/reviews/${entry.id}`, { decision: "confirmed" })}>Conferir recibo</Button>}
              <Button size="sm" variant="outline" disabled={busy} onClick={() => {
                if (window.confirm("Registrar revisão? A fila de origem e o financeiro serão preservados."))
                  void update(`/smart-sync/reviews/${entry.id}`, { decision: "reviewed" });
              }}>Registrar revisão</Button>
            </div>}
            <History events={entry.events} />
          </article>)}
        </section>
      </>}
    </div>}
  </details>;
}

function History({ events }: { events: Event[] }) {
  return <details><summary>Histórico</summary><ul className="break-words">
    {[...events].reverse().map((entry, index) => <li key={index}>{fmtDateTime(entry.at)} · {entry.action} · {entry.actor_id}</li>)}
  </ul></details>;
}

function PolicyForm({ policy, busy, save }: {policy: Policy; busy: boolean; save: (policy: Policy) => void}) {
  const fields = {
    interval_seconds: { label: "Contato (s)", min: 20, max: 120 },
    unstable_seconds: { label: "Instável (s)", min: 45, max: 600 },
    disconnected_seconds: { label: "Offline (s)", min: 90, max: 900 },
    backlog_threshold: { label: "Alerta de pendências", min: 1, max: 10000 },
  } as const;
  return <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    save({
      enforced: values.has("enforced"),
      interval_seconds: Number(values.get("interval_seconds")),
      unstable_seconds: Number(values.get("unstable_seconds")),
      disconnected_seconds: Number(values.get("disconnected_seconds")),
      backlog_threshold: Number(values.get("backlog_threshold")),
    });
  }}>
    <label className="basis-full text-sm"><input name="enforced" type="checkbox" defaultChecked={policy.enforced} /> Exigir dispositivo autorizado nas operações</label>
    {(Object.keys(fields) as (keyof typeof fields)[]).map(field => {
      const { label, min, max } = fields[field];
      return <label key={field} className="max-w-32 text-xs">{label}
        <Input name={field} type="number" required min={min} max={max} step={1} defaultValue={policy[field]} />
      </label>;
    })}
    <Button size="sm" type="submit" disabled={busy}>Salvar política</Button>
  </form>;
}
