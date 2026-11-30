import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiError, apiGet, apiPost } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { lastSync, syncQueue, syncTableSubmissions, useOffline } from "@/lib/offline";
import { contextToken, sameContext, type QueueContext } from "@/lib/queue-context";
import { withRequestTimeout } from "@/lib/request-timeout";
import { listTableSubmissions } from "@/lib/table-submission";
import { RegisterSmartDevice, useSmartContact } from "./SmartSync";
import { cn } from "@/lib/utils";

export default function SyncControl() {
  const { context } = useOffline();
  return <SyncStatus key={context ? contextToken(context) : "unbound"} />;
}

function SyncStatus() {
  const { offline, queue, rejected, context, synchronizing } = useOffline();
  const [open, setOpen] = useState(false);
  const [reviewMessage, setReviewMessage] = useState("");
  const [running, setRunning] = useState(false);
  const [lastAttempt, setLastAttempt] = useState<string | null>(null);
  const [lastContact, setLastContact] = useState<string | null>(null);
  const [lastConfirmed, setLastConfirmed] = useState<string | null>(null);
  const [problem, setProblem] = useState<"auth" | "connection" | null>(null);
  const busy = useRef(false);

  const tables = useQuery({
    queryKey: ["sync-local-tables", context ? contextToken(context) : null],
    queryFn: async () => {
      if (!context) return [];
      const entries = await listTableSubmissions(context);
      return entries.map(({ submission }) => ({ autoSync: submission.autoSync, savedAt: submission.savedAt, reference: submission.ref }));
    },
    enabled: !!context && typeof indexedDB !== "undefined",
    networkMode: "always",
    refetchInterval: open ? 5_000 : 15_000,
  });
  const known = tables.data ?? [];
  const pending = queue.length + known.length;
  const review = rejected.length + known.filter(({ autoSync }) => !autoSync).length;
  const timestamps = [...queue.map(({ queued_at }) => queued_at), ...known.flatMap(({ savedAt }) => savedAt ? [savedAt] : [])];
  const oldest = timestamps.sort()[0];
  const sending = running || synchronizing;
  const smart = useSmartContact(context, open, offline, pending, review, sending);
  const salesSync = lastSync();
  const confirmed = [smart.contact.data?.confirmed_at, lastConfirmed, salesSync?.synced ? salesSync.at : null].filter(Boolean).sort().at(-1);
  const authRequired = !context || problem === "auth";
  const apiReady = smart.health.isSuccess;
  const apiUnavailable = smart.health.isError;
  const failed = problem === "connection" || tables.isError ||
    (smart.contact.isError && !(smart.contact.error instanceof ApiError && smart.contact.error.status === 404));
  const blocked = smart.contact.data?.device_status === "revoked" || smart.device.data?.device?.status === "revoked";
  const state = blocked ? "Dispositivo bloqueado" : offline ? "Offline" : apiUnavailable ? "API indisponível" : authRequired ? "Reautenticação" : sending ? "Sincronizando" :
    failed ? "Falha" : pending || review ? "Pendências" : apiReady && tables.isSuccess ? "Sincronizado" : "Verificando conexão";

  async function synchronize() {
    if (busy.current || offline || !context) return;
    busy.current = true;
    setRunning(true);
    setProblem(null);
    setLastAttempt(new Date().toISOString());
    try {
      const authenticated = await withRequestTimeout(
        signal => apiGet<QueueContext>("/auth/sync-context", signal), 5_000,
      );
      setLastContact(new Date().toISOString());
      if (!sameContext(context, authenticated)) {
        setProblem("auth");
        return;
      }
      const sales = await syncQueue({ force: true, expectedContext: context });
      const orders = await syncTableSubmissions(context);
      if (sales.synced || orders?.synced) setLastConfirmed(new Date().toISOString());
      if (orders?.authRequired) setProblem("auth");
      else if (orders?.unavailable) setProblem("connection");
    } catch (error) {
      if (error instanceof ApiError) setLastContact(new Date().toISOString());
      setProblem(error instanceof ApiError && error.status === 401 ? "auth" : "connection");
    } finally {
      void tables.refetch();
      busy.current = false;
      setRunning(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => {
        setOpen(true);
        if (context && typeof indexedDB !== "undefined") void tables.refetch();
      }} data-testid="global-sync"
        className={cn(
          offline || apiUnavailable || failed || blocked ? "text-red-700 dark:text-red-300" : authRequired ? "text-violet-700 dark:text-violet-300" :
          sending || pending || review ? "text-amber-800 dark:text-amber-300" :
          apiReady && tables.isSuccess ? "text-emerald-700 dark:text-emerald-300" : "text-muted-foreground",
        )}>
        <RefreshCw className={cn("size-4", sending && "motion-safe:animate-spin")} aria-hidden="true" />
        <span className="whitespace-normal text-left">Sync · {state}</span>
        {pending > 0 && <span aria-label={`${pending} registros pendentes`}>{pending}</span>}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>Sincronização deste dispositivo</DialogTitle></DialogHeader>
          <p role="status" data-testid="global-sync-state">{state}</p>
          <dl className="grid grid-cols-2 gap-2 break-words text-sm">
            <dt>Vendas aguardando envio</dt><dd>{queue.length}</dd>
            <dt>Envios de mesa pendentes</dt><dd>{tables.data ? known.length : "Indisponível"}</dd>
            <dt>Em revisão</dt><dd>{review}</dd>
            <dt>Registro mais antigo com data</dt><dd>{oldest ? fmtDateTime(oldest) : "Indisponível"}</dd>
            <dt>Última tentativa manual</dt><dd>{lastAttempt ? fmtDateTime(lastAttempt) : "Nesta sessão, nenhuma"}</dd>
            <dt>Último contato verificado</dt><dd>{fmtDateTime(smart.contact.data?.contact_at ?? lastContact)}</dd>
            <dt>Conexão do dispositivo</dt><dd>{offline ? "Offline" : "Online"}</dd>
            <dt>Prontidão da API</dt><dd>{apiUnavailable ? "Indisponível" : apiReady ? "Pronta" : "Verificando"}</dd>
            <dt>Último envio confirmado</dt><dd>{confirmed ? fmtDateTime(confirmed) : "Indisponível"}</dd>
          </dl>
          {queue.some(({ last_error }) => last_error) && <p className="text-sm text-muted-foreground">
            Falha anterior na fila de vendas: {queue.find(({ last_error }) => last_error)?.last_error}
          </p>}
          {known.filter(row => !row.autoSync).slice(0, 10).map(row => <div key={row.reference} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="break-all">Envio em revisão · {row.reference}</span>
            <Button size="sm" variant="outline" onClick={() => void apiPost("/smart-sync/reviews", {
              reference: row.reference, kind: "table_items", reason: "conflict",
            }).then(() => setReviewMessage("Conciliação solicitada.")).catch(() => setReviewMessage("Conciliação indisponível."))}>
              Solicitar conciliação
            </Button>
          </div>)}
          {reviewMessage && <p role="status">{reviewMessage}</p>}
          {smart.device.isSuccess && <RegisterSmartDevice device={smart.device.data.device && {
            ...smart.device.data.device,
            status: smart.contact.data?.device_status !== "unregistered" ? smart.contact.data?.device_status ?? smart.device.data.device.status : smart.device.data.device.status,
          }} refresh={() => void smart.device.refetch()} />}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" disabled={sending || offline || blocked || !context || problem === "auth"}
              onClick={() => void synchronize()}>Sincronizar agora</Button>
            <Link className="text-sm text-primary underline" to="/mesas-offline" onClick={() => setOpen(false)}>Mesas offline</Link>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
