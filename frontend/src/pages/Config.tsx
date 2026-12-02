import { AdminSecurity } from "@/components/AdminMfa";
import { DisplayControls } from "@/components/DisplayPreferences";
import ReleaseDiagnostics from "@/components/ReleaseDiagnostics";
import PrintAgentSettings from "@/components/PrintAgentSettings";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import SelfTest from "@/components/SelfTest";
import SyncPanel from "@/components/SyncPanel";
import { ServerBackups, SystemPanel } from "@/components/SystemPanels";
import DevicePrinterField from "@/components/DevicePrinterField";
import DriveBackup from "@/components/DriveBackup";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CloudUpload, Download, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import AppShell, { PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { errMsg } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import type { GeneralSettings, Printer, PrinterIn, PrinterPurpose, RestoreIn, RestoreOut } from "@/lib/types";
import { envName, useEnvironments } from "@/lib/environments";
import { CardFeesPanel } from "./Financeiro";
import { Panel } from "./Dashboard";

const invP = () => void queryClient.invalidateQueries({ queryKey: ["printers"] });

export default function Config() {
  const [params, setParams] = useSearchParams();
  const tabs = ["impressoras", "empresa", "taxas", "backup", "autoteste", "sync", "interface", "seguranca", "sistema"];
  const requestedTab = params.get("tab");
  const selectedTab = requestedTab && tabs.includes(requestedTab) ? requestedTab : "impressoras";
  return (
    <AppShell roles={[]}>
      <PageHeader title="Configurações" subtitle="Impressoras, dados da empresa e PIX, taxas de cartão, backup e auto teste" actions={
        <Button variant="outline" render={<Link to="/funcionarios" />}>Apollo Access</Button>
      } />
      <Tabs className="gap-x-5 lg:grid lg:grid-cols-[10rem_minmax(0,1fr)] lg:items-start" value={selectedTab} onValueChange={(tab) => {
        const next = new URLSearchParams(params);
        next.set("tab", tab);
        setParams(next, { replace: true });
      }}>
        <TabsList className="max-w-full flex-wrap justify-start group-data-horizontal/tabs:h-auto lg:w-full lg:flex-col lg:items-stretch lg:gap-1 lg:border lg:border-border lg:bg-panel lg:p-2 [&>[data-slot=tabs-trigger]]:lg:justify-start">
          <TabsTrigger value="impressoras" data-testid="config-tab-printers">Impressoras</TabsTrigger>
          <TabsTrigger value="empresa" data-testid="config-tab-company">Empresa & PIX</TabsTrigger>
          <TabsTrigger value="taxas" data-testid="config-tab-fees">Taxas de cartão</TabsTrigger>
          <TabsTrigger value="backup" data-testid="config-tab-backup">Backup</TabsTrigger>
          <TabsTrigger value="autoteste" data-testid="config-tab-selftest">Auto teste</TabsTrigger>
          <TabsTrigger value="sync" data-testid="config-tab-sync">Sincronização</TabsTrigger>
          <TabsTrigger value="interface">Visualização</TabsTrigger>
          <TabsTrigger value="seguranca">Segurança da Informação</TabsTrigger>
          <TabsTrigger value="sistema" data-testid="config-tab-system">Sistema</TabsTrigger>
        </TabsList>
        <TabsContent value="impressoras" className="mt-3 lg:mt-0"><Printers /></TabsContent>
        <TabsContent value="empresa" className="mt-3 lg:mt-0"><Company /></TabsContent>
        <TabsContent value="taxas" className="mt-0"><CardFeesPanel /></TabsContent>
        <TabsContent value="backup" className="mt-3 lg:mt-0"><Backup flash={params.get("drive")} /></TabsContent>
        <TabsContent value="autoteste" className="mt-3 lg:mt-0"><SelfTest /></TabsContent>
        <TabsContent value="sync" className="mt-3 lg:mt-0"><SyncPanel /></TabsContent>
        <TabsContent value="interface" className="min-w-0 rounded border border-border bg-panel p-3"><DisplayControls /></TabsContent>
        <TabsContent value="seguranca" className="mt-3 lg:mt-0"><AdminSecurity /></TabsContent>
        <TabsContent value="sistema" className="mt-3 lg:mt-0"><ReleaseDiagnostics /><SystemPanel /></TabsContent>
      </Tabs>
    </AppShell>
  );
}

function usePurposes() {
  const envs = useEnvironments();
  const label = (k: PrinterPurpose) => (k === "caixa" ? "Caixa / cupom" : envName(envs.data, k));
  return { keys: ["caixa", ...(envs.data ?? []).map((e) => e.key)], label };
}

function Printers() {
  const { label } = usePurposes();
  const q = useQuery({ queryKey: ["printers"], queryFn: () => apiGet<Printer[]>("/printers") });
  const [editing, setEditing] = useState<Printer | "new" | null>(null);
  const del = useMutation({ mutationFn: (id: string) => apiDelete(`/printers/${id}`), onSuccess: invP, onError: (e) => toast.error(errMsg(e)) });
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-zinc-400">Cada impressora atende um ambiente. Os tickets saem automaticamente pela Central de Impressão.</p>
        <Button onClick={() => setEditing("new")} data-testid="printer-new-button"><Plus className="size-4" /> Nova impressora</Button>
      </div>
      <div className="mb-3 rounded border border-border bg-panel">
        <Table stacked aria-label="Impressoras cadastradas">
          <TableHeader><TableRow>
            <TableHead>Impressora</TableHead><TableHead>Destino</TableHead><TableHead>Papel e vias</TableHead>
            <TableHead>Situação</TableHead><TableHead className="text-right">Ações</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {(q.data ?? []).map((p) => (
              <TableRow key={p.id} data-testid={`printer-card-${p.id}`}>
                <TableCell label="Impressora" className="whitespace-normal wrap-anywhere font-medium">{p.name}</TableCell>
                <TableCell label="Destino" className="whitespace-normal wrap-anywhere">
                  {label(p.purpose)}{p.device_name && ` · ${p.device_name}`}{p.ip && ` · ${p.ip}`}
                </TableCell>
                <TableCell label="Papel e vias">{p.paper} · {p.copies} via(s)</TableCell>
                <TableCell label="Situação"><Badge variant="outline">{p.active ? "Ativa" : "Inativa"}</Badge></TableCell>
                <TableCell label="Ações" className="text-right">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(p)} data-testid={`printer-edit-${p.id}`}><Pencil className="size-3.5" /> Editar</Button>
                  <Button size="sm" variant="ghost" aria-label={`Excluir ${p.name}`} onClick={() => window.confirm(`Excluir ${p.name}?`) && del.mutate(p.id)} data-testid={`printer-delete-${p.id}`}><Trash2 className="size-3.5" /></Button>
                </TableCell>
              </TableRow>
            ))}
            {q.data?.length === 0 && <TableRow><TableCell colSpan={5} className="py-4 text-center text-muted-foreground">Nenhuma impressora cadastrada.</TableCell></TableRow>}
          </TableBody>
        </Table>
        {q.isError && <p role="alert" className="p-2 text-sm text-destructive">{errMsg(q.error)}</p>}
      </div>
      <PrintAgentSettings printers={q.data ?? []} />
      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent className="border-white/10 bg-elevated sm:max-w-sm" data-testid="printer-dialog">
          {editing && <PrinterForm key={editing === "new" ? "n" : editing.id} editing={editing} onClose={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function PrinterForm({ editing, onClose }: { editing: Printer | "new"; onClose: () => void }) {
  const P = usePurposes();
  const [f, setF] = useState<PrinterIn>(editing === "new" ? { name: "", purpose: "cozinha", paper: "80mm", ip: "", device_name: "", copies: 2, active: true } : { ...editing });
  const [copiesDraft, setCopiesDraft] = useState(() => String(f.copies));
  const copies = Number(copiesDraft.trim());
  const validCopies = /^\d+$/.test(copiesDraft.trim()) && copies >= 1 && copies <= 5;
  const save = useMutation({
    mutationFn: () => {
      const payload = { ...f, copies };
      return editing === "new" ? apiPost<Printer>("/printers", payload) : apiPut<Printer>(`/printers/${editing.id}`, payload);
    },
    onSuccess: () => { toast.success("Impressora salva"); invP(); onClose(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <>
      <DialogHeader><DialogTitle className="font-heading text-white">{editing === "new" ? "Nova impressora" : "Editar impressora"}</DialogTitle></DialogHeader>
      <Input placeholder="Nome (ex: Térmica Cozinha)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="printer-name-input" />
      <div className="grid grid-cols-2 gap-3">
        <div><Label className="text-xs text-zinc-400">Imprime (ambiente)</Label>
          <Select value={f.purpose} onValueChange={(v: string) => setF({ ...f, purpose: v as PrinterPurpose })}>
            <SelectTrigger className="mt-1 w-full" data-testid="printer-purpose-select"><SelectValue>{(v) => P.label(v as string)}</SelectValue></SelectTrigger>
            <SelectContent>{P.keys.map((k) => <SelectItem key={k} value={k}>{P.label(k)}</SelectItem>)}</SelectContent>
          </Select></div>
        <div><Label className="text-xs text-zinc-400">Papel</Label>
          <Select value={f.paper} onValueChange={(v: string) => setF({ ...f, paper: v as PrinterIn["paper"], economic: v !== "A4" && f.economic })}>
            <SelectTrigger className="mt-1 w-full" data-testid="printer-paper-select"><SelectValue /></SelectTrigger>
            <SelectContent>{["58mm", "80mm", "A4"].map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}</SelectContent>
          </Select></div>
        <div><Label className="text-xs text-zinc-400">IP (opcional)</Label><Input value={f.ip} placeholder="192.168.0.50" onChange={(e) => setF({ ...f, ip: e.target.value })} className="mt-1 font-mono" data-testid="printer-ip-input" /></div>
        <DevicePrinterField value={f.device_name ?? ""} onChange={(v) => setF({ ...f, device_name: v, economic: !!v.trim() && f.economic })} />
        <div>
          <Label htmlFor="printer-copies" className="text-xs text-zinc-400">Vias</Label>
          <Input id="printer-copies" value={copiesDraft} inputMode="numeric" onChange={(event) => setCopiesDraft(event.target.value)}
            aria-invalid={!validCopies} aria-describedby={!validCopies ? "printer-copies-error" : undefined}
            className="mt-1 font-mono" data-testid="printer-copies-input" />
          {!validCopies && <p id="printer-copies-error" className="mt-1 text-xs text-red-400">Informe de 1 a 5 vias.</p>}
        </div>
      </div>
      {f.paper !== "A4" && (
        <label className="flex items-center gap-2 text-sm text-zinc-300">
          <Checkbox checked={!!f.economic} disabled={!f.device_name.trim()}
            onCheckedChange={(v) => setF({ ...f, economic: !!v })} />
          Comprimento econômico no Windows
        </label>
      )}
      <label className="flex items-center gap-2 text-sm text-zinc-300"><Checkbox checked={f.active} onCheckedChange={(v) => setF({ ...f, active: !!v })} data-testid="printer-active-checkbox" /> Ativa</label>
      <Button disabled={f.name.trim().length < 2 || !validCopies || save.isPending} onClick={() => save.mutate()} data-testid="printer-save-button">Salvar</Button>
    </>
  );
}

function Company() {
  const q = useQuery({ queryKey: ["settings-general"], queryFn: () => apiGet<GeneralSettings>("/settings/general") });
  return q.data ? <CompanyForm key={JSON.stringify(q.data)} init={q.data} /> : null;
}

function CompanyForm({ init }: { init: GeneralSettings }) {
  const [f, setF] = useState<GeneralSettings>({ ...{ company_name: "", trade_name: "", logo_url: "", cnpj: "", ie: "", city: "", receipt_footer: "", alert_phone: "", pix_key: "", pix_holder: "", phone: "", address: "" }, ...init });
  const save = useMutation({
    mutationFn: () => apiPut<GeneralSettings>("/settings/general", f),
    onSuccess: () => { toast.success("Configurações salvas"); void queryClient.invalidateQueries({ queryKey: ["settings-general"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const field = (k: Exclude<keyof GeneralSettings, "pix_extra_keys" | "card_brands">, label: string, ph: string) => (
    <div><Label className="text-xs text-zinc-400">{label}</Label><Input value={f[k]} placeholder={ph} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="mt-1" data-testid={`settings-${k}-input`} /></div>
  );
  return (
    <Panel title="Dados da empresa (aparecem no cupom, pré-conta e nota) e PIX">
      <div className="grid gap-3 sm:grid-cols-2">
        {field("trade_name", "Nome do estabelecimento", "Nome do seu restaurante")}
        {field("logo_url", "URL HTTPS da logomarca (opcional)", "https://exemplo.com/logo.png")}
        {field("company_name", "Razão social", "Razão social do estabelecimento")}
        {field("cnpj", "CNPJ", "00.000.000/0001-00")}
        {field("ie", "Inscrição estadual", "Isento ou número")}
        {field("city", "Cidade / UF", "Belo Horizonte/MG")}
        {field("receipt_footer", "Mensagem no rodapé do cupom", "Obrigado pela preferência!")}
        {field("alert_phone", "Seu WhatsApp para lembretes de contas", "(31) 99999-0000")}
        {field("pix_key", "Chave PIX", "CNPJ, e-mail, telefone ou aleatória")}
        {field("pix_holder", "Nome do recebedor", "Nome do recebedor")}
        {field("phone", "Telefone / WhatsApp da loja", "(11) 99999-0000")}
        {field("address", "Endereço", "Rua…")}
      </div>
      <label className="mt-3 block text-sm">Chaves PIX adicionais, uma por linha (até 10)
        <textarea className="mt-1 block w-full rounded border border-white/15 bg-background p-2"
          defaultValue={f.pix_extra_keys?.join("\n") ?? ""}
          onChange={(event) => setF({ ...f, pix_extra_keys: event.target.value.split("\n").map((key) => key.trim()).filter(Boolean).slice(0, 10) })} />
      </label>
      <fieldset className="mt-3 flex flex-wrap gap-3">
        <legend className="mb-2 text-sm">Bandeiras disponíveis no caixa</legend>
        {(["visa", "mastercard", "elo"] as const).map((brand) => {
          const brands = f.card_brands ?? ["visa", "mastercard", "elo"];
          return <label key={brand} className="flex items-center gap-2 capitalize">
            <Checkbox checked={brands.includes(brand)} disabled={brands.length === 1 && brands.includes(brand)}
              onCheckedChange={(checked) => setF({ ...f, card_brands: checked ? [...brands, brand] : brands.filter((entry) => entry !== brand) })} />
            {brand}
          </label>;
        })}
      </fieldset>
      <Button className="mt-4" onClick={() => save.mutate()} disabled={save.isPending} data-testid="settings-save-button">Salvar</Button>
    </Panel>
  );
}

type CloudRun = {
  status: "running" | "verified" | "failed";
  at: string;
  name?: string;
  size_bytes?: number;
  sha256?: string;
};

const backupStatus = {
  unconfigured: "Aguardando configuração",
  waiting: "Aguardando primeira execução",
  running: "Em andamento",
  verified: "SHA-256 verificado",
  failed: "Falha na última execução",
  overdue: "Execução atrasada",
  unavailable: "Histórico indisponível",
};
const backupTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

function CloudBackups() {
  const status = useQuery({
    queryKey: ["cloud-backup-status"],
    queryFn: () => apiGet<{
      configured: boolean; manual_enabled: boolean; destination: string; status: keyof typeof backupStatus;
      latest: CloudRun | null; history: CloudRun[]; next_scheduled_at: string | null;
      last_restore: { at: string; name: string; duration_seconds: number; sha256: string } | null;
    }>("/backups/cloud"),
    refetchInterval: 10_000,
  });
  const request = useMutation({
    mutationFn: () => apiPost<{ message: string }>("/backups/cloud/request"),
    onSuccess: (result) => { toast.success(result.message); void status.refetch(); },
    onError: (error) => toast.error(errMsg(error)),
  });
  const backup = status.data;
  if (status.isLoading) return null;
  return <Panel title="Backup externo">
    {status.isError ? <p role="alert">Não foi possível consultar o backup externo.</p> : backup && <>
      <p role="status" className="font-medium">{backupStatus[backup.status]}</p>
      {backup.configured && <>
        <dl className="mt-3 grid gap-2 text-sm">
          <div><dt className="text-muted-foreground">Destino</dt><dd className="break-words">{backup.destination}</dd></div>
          <div><dt className="text-muted-foreground">Última cópia verificada</dt><dd>{backup.latest ? backupTime.format(new Date(backup.latest.at)) : "Pendente"}{backup.latest?.size_bytes != null && ` · ${new Intl.NumberFormat("pt-BR").format(backup.latest.size_bytes)} bytes`}</dd></div>
          {backup.latest?.sha256 && <div><dt className="text-muted-foreground">SHA-256</dt><dd className="break-all font-mono text-xs">{backup.latest.sha256}</dd></div>}
          <div><dt className="text-muted-foreground">Última restauração validada</dt>
            <dd>{backup.last_restore ? `${backupTime.format(new Date(backup.last_restore.at))} · ${backup.last_restore.duration_seconds} s` : "Sem ensaio registrado"}</dd>
            {backup.last_restore && <dd className="break-all font-mono text-xs">{backup.last_restore.name}</dd>}
          </div>
          {backup.next_scheduled_at && <div><dt className="text-muted-foreground">Próxima cópia prevista</dt><dd>{backupTime.format(new Date(backup.next_scheduled_at))}</dd></div>}
        </dl>
        {backup.manual_enabled && <Button className="mt-3" variant="outline" disabled={request.isPending || backup.status === "running"}
          onClick={() => request.mutate()}>Solicitar backup externo</Button>}
        {backup.history.length > 0 && <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-medium">Histórico de execuções</summary>
          <ul className="mt-2 space-y-1">{backup.history.map((entry) =>
            <li key={entry.at}>{backupTime.format(new Date(entry.at))} · {backupStatus[entry.status]}</li>)}</ul>
        </details>}
        <p className="mt-3 text-sm text-muted-foreground">Para conferir uma restauração, use o procedimento de banco descartável do Apollo no host de recuperação.</p>
      </>}
    </>}
  </Panel>;
}

function Backup({ flash }: { flash: string | null }) {
  const choice = useQuery({ queryKey: ["backup-destination"], queryFn: () => apiGet<{ destination: "pc" | "google_drive" | null }>("/settings/backup-destination") });
  const drive = useQuery({ queryKey: ["drive-status"], queryFn: () => apiGet<{ connected: boolean; auto: boolean }>("/drive/status") });
  const choose = useMutation({
    mutationFn: (destination: "pc" | "google_drive") => apiPut("/settings/backup-destination", { destination }),
    onSuccess: () => { toast.success("Destino de backup configurado"); void queryClient.invalidateQueries({ queryKey: ["backup-destination"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/backup", { credentials: "include" });
      if (!r.ok) throw new Error(`Erro ${r.status}`);
      const blob = await r.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `backup-apollo-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast.success("Backup baixado. Guarde o arquivo em local seguro.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha no backup");
    } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
    <div className="lg:col-span-2 rounded-xl border border-amber-400/40 bg-amber-400/10 p-4" data-testid="mandatory-backup-choice">
      <h2 className="font-semibold">Configuração obrigatória de backup</h2>
      <p className="mt-1 text-sm text-zinc-300">Escolha onde guardar as cópias de segurança. Google Drive pode enviar automaticamente; no PC é necessário baixar o arquivo diariamente.</p>
      {choice.isError && <p role="alert" className="mt-2 text-red-300">Não foi possível verificar o destino do backup.</p>}
      <p className="mt-2 text-sm">Destino: <strong>{choice.data?.destination === "pc" ? "PC (manual)" : choice.data?.destination === "google_drive" ? "Google Drive (automático)" : "Não configurado"}</strong></p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="outline" disabled={choose.isPending} onClick={() => choose.mutate("pc")} data-testid="backup-choose-pc">Selecionar PC</Button>
        <Button variant="outline" disabled={choose.isPending || !drive.data?.connected || !drive.data?.auto} onClick={() => choose.mutate("google_drive")} data-testid="backup-choose-drive">Selecionar Google Drive</Button>
      </div>
      {!drive.data?.connected && <p className="mt-2 text-xs text-amber-200">Para escolher Google Drive, conecte a conta abaixo e ative o backup automático.</p>}
      {choice.data?.destination === "pc" && <p className="mt-2 text-xs text-amber-200">Backup no PC não é automático: baixe e guarde o arquivo em local seguro todos os dias.</p>}
    </div>
    <CloudBackups />
    <ServerBackups />
    <DriveBackup flash={flash} />
    <Panel title="Backup manual (baixar arquivo)">
      <p className="text-sm text-zinc-400">Gera um arquivo com produtos (incluindo imagens), estoque, vendas, caixa, fiado, funcionários (sem PINs) e configurações.</p>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-zinc-300">
        <li>Clique em “Baixar backup”.</li>
        <li>Abra o Google Drive e envie o arquivo para uma pasta (ex: “Backups Espeteria”).</li>
      </ol>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={download} disabled={busy} data-testid="backup-download-button"><Download className="size-4" /> {busy ? "Gerando…" : "Baixar backup"}</Button>
        <a href="https://drive.google.com/drive/my-drive" target="_blank" rel="noreferrer"><Button variant="outline" data-testid="backup-open-drive"><CloudUpload className="size-4" /> Abrir Google Drive</Button></a>
      </div>
    </Panel>
    <Restore />
    </div>
  );
}

function Restore() {
  const [file, setFile] = useState<{ name: string; body: RestoreIn; summary: string } | null>(null);
  const [result, setResult] = useState("");
  const run = useMutation({
    mutationFn: (b: RestoreIn) => apiPost<RestoreOut>("/backup/restore", b),
    onSuccess: (r) => { setResult(r.message); setFile(null); toast.success(r.message); void queryClient.invalidateQueries(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const pick = async (f: File) => {
    try {
      const json = JSON.parse(await f.text()) as Partial<RestoreIn> & { created_at?: string };
      if (!json.data || typeof json.data !== "object") throw new Error("Arquivo não é um backup do sistema");
      const n = (k: string) => (Array.isArray(json.data?.[k]) ? json.data[k].length : 0);
      setFile({ name: f.name, body: { data: json.data, data_sha256: json.data_sha256 }, summary: `${n("products")} produtos · ${n("orders")} vendas · ${n("employees")} funcionários · ${n("fiado_customers")} clientes fiado${json.created_at ? ` · gerado em ${json.created_at}` : ""}` });
      setResult("");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Arquivo inválido"); }
  };
  return (
    <Panel title="Restaurar backup (novo computador)">
      <p className="text-sm text-zinc-400">Baixe o arquivo do Google Drive e envie aqui. <b className="text-amber-300">Os dados atuais serão substituídos</b> pelos do backup. Funcionários mantêm os PINs deste sistema; quem não existir aqui volta inativo até você cadastrar um PIN.</p>
      <label className="mt-4 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 px-4 py-5 text-sm text-zinc-300 transition-colors duration-150 hover:border-primary/50">
        <Upload className="size-4" /> {file ? file.name : "Escolher arquivo de backup (.json)"}
        <input type="file" accept="application/json,.json" className="hidden" data-testid="restore-file-input" onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); e.target.value = ""; }} />
      </label>
      {file && (
        <div className="mt-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3" data-testid="restore-preview">
          <p className="text-sm text-amber-200">{file.summary}</p>
          <p className="mt-1 text-xs text-amber-200">{file.body.data_sha256 ? "O servidor vai conferir a soma SHA-256 antes de restaurar." : "Backup anterior sem soma SHA-256. O servidor vai conferir a estrutura do arquivo."}</p>
          <Button className="mt-3" variant="destructive" disabled={run.isPending} onClick={() => window.confirm("Substituir os dados atuais pelos do backup?") && run.mutate(file.body)} data-testid="restore-confirm-button">
            {run.isPending ? "Restaurando…" : "Restaurar agora"}
          </Button>
        </div>
      )}
      {result && <p className="mt-3 text-sm text-emerald-300" data-testid="restore-result">{result}</p>}
    </Panel>
  );
}
