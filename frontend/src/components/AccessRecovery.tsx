import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { errMsg, fmtDateTime } from "@/lib/format";

type Kind = "pin" | "password";
type Decision = "analyze" | "verify" | "refuse" | "authorize";

export function AccessRecoveryLogin({ initialUsername }: { initialUsername: string }) {
  const [username, setUsername] = useState(initialUsername);
  const [reason, setReason] = useState("");
  const [protocol, setProtocol] = useState("");
  const [credential, setCredential] = useState("");
  const [receipt, setReceipt] = useState("");
  const [kind, setKind] = useState<Kind>();
  const [redeem, setRedeem] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (kind) {
        await apiPost("/auth/access-recovery/replace", { credential });
        setKind(undefined);
        setRedeem(false);
        setReceipt("Credencial alterada. Entre novamente para acessar o PDV.");
      } else if (redeem) {
        const result = await apiPost<{ kind: Kind }>("/auth/access-recovery/exchange", { protocol: protocol.trim(), credential: credential.trim() });
        setKind(result.kind);
      } else {
        const result = await apiPost<{ protocol: string; message: string }>("/auth/access-recovery/requests", { username, reason });
        setProtocol(result.protocol);
        setReceipt(`${result.message} ${result.protocol}`);
        setReason("");
      }
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
      setCredential("");
    }
  }

  return <form className="mt-3 space-y-2" onSubmit={event => void submit(event)}>
    {kind ? <>
      <label htmlFor="access-replacement">{kind === "pin" ? "Novo PIN" : "Nova senha"}</label>
      <Input id="access-replacement" value={credential} type="password" autoComplete="new-password"
        inputMode={kind === "pin" ? "numeric" : undefined} minLength={kind === "pin" ? 4 : 12}
        maxLength={kind === "pin" ? 6 : 72} required onChange={event => setCredential(event.target.value)} />
    </> : redeem ? <>
      <label htmlFor="access-protocol">Protocolo</label>
      <Input id="access-protocol" value={protocol} required maxLength={32} onChange={event => setProtocol(event.target.value)} />
      <label htmlFor="access-code">Credencial temporária</label>
      <Input id="access-code" value={credential} type="password" autoComplete="off" required maxLength={43}
        onChange={event => setCredential(event.target.value)} />
    </> : <>
      <p>Solicite ao administrador a recuperação de acesso. Informe o motivo sem incluir senhas ou PINs.</p>
      <label htmlFor="access-user">Identificador do usuário</label>
      <Input id="access-user" value={username} required maxLength={128} onChange={event => setUsername(event.target.value)} />
      <label htmlFor="access-reason">Motivo</label>
      <textarea id="access-reason" className="block w-full rounded border border-border bg-panel p-2" value={reason}
        required minLength={3} maxLength={300} onChange={event => setReason(event.target.value)} />
    </>}
    {receipt && <p role="status" className="select-all break-all">{receipt}</p>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" disabled={busy}>{kind ? "Salvar nova credencial" : redeem ? "Validar credencial" : "Solicitar recuperação"}</Button>
      {!kind && <Button type="button" variant="ghost" disabled={busy} onClick={() => { setRedeem(!redeem); setError(""); setCredential(""); }}>
        {redeem ? "Voltar à solicitação" : "Já tenho uma credencial temporária"}
      </Button>}
    </div>
  </form>;
}

const STATES: Record<string, string> = {
  received: "Recebida", review: "Em análise", verification: "Verificação de identidade",
  refused: "Recusada", authorized: "Autorizada", issuing: "Em emissão", issued: "Emitida", completed: "Concluída",
};
type Row = { protocol: string; username: string; reason: string; status: string; at: string; employee_id?: string; events?: Event[] };
type Event = { actor_id: string; at: string; result: string; action: string };

export function AccessRecoveryCenter() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [issued, setIssued] = useState<{ protocol: string; credential: string; expires_at: string }>();
  const [audit, setAudit] = useState<Event[]>();
  const q = useQuery({
    queryKey: ["access-recovery-requests"],
    queryFn: () => apiGet<Row[]>("/access-recovery/requests"),
    enabled: open,
  });

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setIssued(undefined);
    setError("");
    setAudit(undefined);
    try { await action(); } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  function decide(row: Row, decision: Decision) {
    if (decision === "authorize" && !window.confirm("Você verificou a identidade por um canal autorizado?")) return;
    void act(async () => {
      await apiPut(`/access-recovery/requests/${row.protocol}`, { decision, identity_verified: decision === "authorize" });
      await q.refetch();
    });
  }

  function issue(row: Row, kind: Kind) {
    void act(async () => {
      const result = await apiPost<{ credential: string; expires_at: string }>(`/access-recovery/requests/${row.protocol}/issue`, { kind });
      setIssued({ ...result, protocol: row.protocol });
      await q.refetch();
    });
  }

  return <details className="rounded-xl border border-border bg-panel p-4" onToggle={event => {
    setOpen(event.currentTarget.open);
    if (!event.currentTarget.open) setIssued(undefined);
  }}>
    <summary className="cursor-pointer font-semibold">Solicitações de recuperação de acesso</summary>
    {open && <div className="mt-3 space-y-3">
      {q.isLoading && <p>Carregando solicitações…</p>}
      {(q.isError || error) && <p role="alert">{error || errMsg(q.error)}</p>}
      {q.data?.length === 0 && <p>Nenhuma solicitação registrada.</p>}
      {issued && <section aria-label="Credencial temporária de laboratório" className="space-y-2 rounded border border-primary p-3">
        <p>Entrega de laboratório. Protocolo {issued.protocol}, válido até {fmtDateTime(issued.expires_at)}.</p>
        <p className="select-all break-all font-mono" data-testid="temporary-credential">{issued.credential}</p>
        <Button size="sm" variant="outline" onClick={() => setIssued(undefined)}>Ocultar credencial</Button>
      </section>}
      {q.data?.map(row => <article key={row.protocol} className="space-y-2 rounded border border-border p-3">
        <p className="break-all font-medium">{row.username} · {STATES[row.status] ?? row.status}</p>
        <p className="break-all text-xs text-muted-foreground">{row.protocol} · {fmtDateTime(row.at)}</p>
        <p className="whitespace-pre-wrap break-words text-sm">{row.reason}</p>
        {!!row.events?.length && <details className="text-sm">
          <summary>Histórico da solicitação</summary>
          <ul className="list-disc pl-5">{row.events.map((entry, index) =>
            <li key={index}>{fmtDateTime(entry.at)} · {entry.action} · {entry.actor_id} · {entry.result}</li>)}</ul>
        </details>}
        <div className="flex flex-wrap gap-2">
          {row.status === "received" && <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(row, "analyze")}>Analisar</Button>}
          {["received", "review"].includes(row.status) && <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(row, "verify")}>Pedir verificação</Button>}
          {["review", "verification"].includes(row.status) && <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(row, "authorize")}>Autorizar emissão</Button>}
          {["received", "review", "verification", "authorized"].includes(row.status) &&
            <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(row, "refuse")}>Recusar</Button>}
          {row.status === "authorized" && <>
            <Button size="sm" disabled={busy} onClick={() => issue(row, "password")}>Emitir para senha</Button>
            <Button size="sm" disabled={busy} onClick={() => issue(row, "pin")}>Emitir para PIN</Button>
          </>}
          {row.employee_id && <Button size="sm" variant="outline" disabled={busy} onClick={() => {
            const id = row.employee_id!;
            void act(async () => setAudit(await apiGet<Event[]>(`/access-recovery/audit/${id}`)));
          }}>Consultar auditoria</Button>}
        </div>
      </article>)}
      {audit && <section aria-label="Auditoria de recuperação">
        <ul className="list-disc pl-5 text-sm">{audit.map((value, index) =>
          <li key={index}>{fmtDateTime(value.at)} · {value.action} · {value.actor_id} · {value.result}</li>)}</ul>
      </section>}
    </div>}
  </details>;
}
