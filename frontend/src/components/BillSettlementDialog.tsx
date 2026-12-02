import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import PaymentDialog from "@/components/PaymentDialog";
import { apiGet, apiPost } from "@/lib/api";
import { cashAmount } from "@/lib/catalog-form";
import { brl, errMsg, payLabel } from "@/lib/format";
import { useOffline } from "@/lib/offline";
import { queryClient } from "@/lib/queryClient";
import type { PayIn } from "@/lib/types";

type Receipt = {
  id: string; number: number; amount_cents: number; refunded_cents: number;
  methods: Record<string, number>;
  refunds: { id: string; amount_cents: number; reason: string; method: string }[];
};
type Share = {
  id: string; name: string; revision: number; amount_cents: number; confirmed_cents: number;
  refunded_cents: number; payments: Receipt[];
};
type Division = { total_cents: number; balance_cents: number; released: boolean; shares: Share[] };
type Target = { share: Share; cents: number; cashSessionId: string };
type RefundTarget = { share: Share; receipt: Receipt };
const money = (cents: number) => brl(cents / 100);
const centsFromText = (value: string) => Math.round((cashAmount(value) ?? 0) * 100);
function methodLabel(key: string) {
  const [method, brand] = key.split(":");
  return payLabel(method, brand);
}

export default function BillSettlementDialog({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const { offline } = useOffline();
  const path = `/orders/${orderId}/bill-division`;
  const queryKey = ["bill-division", orderId];
  const query = useQuery({ queryKey, queryFn: () => apiGet<Division>(path), refetchInterval: 5000 });
  const cash = useQuery({ queryKey: ["cash", "current"], queryFn: () => apiGet<{id:string} | null>("/cash/current") });
  const [pay, setPay] = useState<Target>();
  const [refund, setRefund] = useState<RefundTarget>();
  const [selectedAmount, setSelectedAmount] = useState("");
  const [selectedShare, setSelectedShare] = useState("");
  const [refundAmount, setRefundAmount] = useState("");
  const [method, setMethod] = useState("");
  const [reason, setReason] = useState("");
  const [pin, setPin] = useState("");
  const refresh = () => {
    for (const key of ["bill-division", "tables", "table-order", "table-overview", "orders-history", "cash", "dashboard", "dre"]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
  const action = useMutation({
    mutationFn: ({ suffix, body }: { suffix: string; body: object }) =>
      apiPost<unknown>(`${path}/${suffix}`, body),
    onSuccess: (_, input) => {
      setPay(undefined); setRefund(undefined); setPin(""); setSelectedAmount("");
      refresh();
      if (input.suffix === "cancel") onClose();
    },
    onError: refresh,
  });
  const division = query.data;
  const disabled = offline || action.isPending;
  return <>
    <Dialog open onOpenChange={(open) => { if (!open && !action.isPending) onClose(); }}>
      <DialogContent className="flex max-h-[91dvh] flex-col overflow-hidden sm:max-w-3xl">
        <DialogHeader><DialogTitle>Quitação de cotas</DialogTitle></DialogHeader>
        <div className="min-h-0 space-y-3 overflow-y-auto">
          {query.isPending && <p role="status">Consultando cotas…</p>}
          {query.isError && <p role="alert">{errMsg(query.error)}</p>}
          {action.isError && <p role="alert" className="text-destructive">{errMsg(action.error)}</p>}
          {!offline && cash.isSuccess && !cash.data && <p role="status">Abra o caixa para receber cotas.</p>}
          {offline && <p role="status">Conecte-se para confirmar pagamentos ou estornos.</p>}
          {division && <>
            <dl className="grid grid-cols-3 gap-2 rounded border border-border bg-panel p-3 text-sm">
              <div><dt>Distribuído</dt><dd>{money(division.total_cents)}</dd></div>
              <div><dt>Confirmado líquido</dt><dd>{money(division.total_cents - division.balance_cents)}</dd></div>
              <div><dt>Saldo restante</dt><dd>{money(division.balance_cents)}</dd></div>
            </dl>
            {division.shares.map((share) => {
              const remaining = share.amount_cents - share.confirmed_cents;
              return <section className="space-y-2 rounded border border-border p-3" key={share.id} aria-label={share.name}>
                <div className="flex flex-wrap justify-between gap-2">
                  <h3 className="font-semibold">{share.name}</h3>
                  <span>{remaining ? (share.confirmed_cents ? "Parcial" : share.refunded_cents ? "Estornado" : "Pendente") : "Quitado"} · {money(remaining)}</span>
                </div>
                {!!remaining && <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
                  event.preventDefault();
                  const cents = selectedShare === share.id && selectedAmount ? centsFromText(selectedAmount) : remaining;
                  if (cents > 0 && cents <= remaining && !disabled && cash.data) {
                    action.reset(); setPay({ share, cents, cashSessionId: cash.data.id });
                  }
                }}>
                  <label className="grid gap-1 text-sm">Valor a receber
                    <Input inputMode="decimal" value={selectedShare === share.id ? selectedAmount : ""}
                      placeholder={money(remaining)} onChange={event => {
                        setSelectedShare(share.id); setSelectedAmount(event.target.value);
                      }} />
                  </label>
                  <Button type="submit" disabled={disabled || !cash.data || (selectedShare === share.id && !!selectedAmount &&
                    (centsFromText(selectedAmount) <= 0 || centsFromText(selectedAmount) > remaining))}>Receber cota</Button>
                </form>}
                {share.payments.map(receipt => <div className="rounded bg-panel p-2 text-sm" key={receipt.id}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>Recibo #{receipt.number} · {money(receipt.amount_cents)} · Estornado {money(receipt.refunded_cents)}</span>
                    <Button size="sm" variant="outline" disabled={disabled || receipt.refunded_cents === receipt.amount_cents}
                      onClick={() => {
                        action.reset(); setRefund({ share, receipt }); setMethod(Object.keys(receipt.methods).find(key => receipt.methods[key] > 0) ?? "");
                        setRefundAmount(""); setReason(""); setPin("");
                      }}>Estornar</Button>
                  </div>
                  {receipt.refunds.map(entry => <p key={entry.id} className="text-xs text-muted-foreground">
                    {money(entry.amount_cents)} · {methodLabel(entry.method)} · {entry.reason}
                  </p>)}
                </div>)}
              </section>;
            })}
            {!division.released && !division.balance_cents && <Button disabled={disabled}
              onClick={() => action.mutate({ suffix: "release", body: {} })}>Liberar após entrega</Button>}
            {!division.shares.some(share => share.payments.length) && <Button variant="outline" disabled={disabled}
              onClick={() => action.mutate({ suffix: "cancel", body: {} })}>Desfazer divisão sem pagamentos</Button>}
          </>}
        </div>
      </DialogContent>
    </Dialog>
    {pay && <PaymentDialog open onOpenChange={(open) => { if (!open && !action.isPending) setPay(undefined); }}
      partialMode fixedShare subtotal={pay.cents / 100} title={`Receber · ${pay.share.name}`}
      connectionRequired={offline} pending={action.isPending} confirmationError={action.isError ? errMsg(action.error) : undefined} onConfirm={(payment: PayIn) =>
        action.mutate({ suffix: `${pay.share.id}/pay`, body: { amount_cents: pay.cents, share_revision: pay.share.revision, expected_cash_session_id: pay.cashSessionId, payment } })} />}
    {refund && <Dialog open onOpenChange={(open) => { if (!open && !action.isPending) { setRefund(undefined); setPin(""); } }}>
      <DialogContent className="max-h-[91dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>Estorno · recibo #{refund.receipt.number}</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={event => {
          event.preventDefault();
          if (disabled) return;
          action.mutate({ suffix: `${refund.share.id}/payments/${refund.receipt.id}/refund`, body: {
            amount_cents: centsFromText(refundAmount), share_revision: refund.share.revision, method, reason, manager_pin: pin || null,
          } });
        }}>
          <p className="text-sm text-muted-foreground">Registre a reversão contábil no método da cobrança. Execute a devolução externa separadamente, quando aplicável.</p>
          <label className="grid gap-1 text-sm">Método
            <select className="rounded border border-border bg-panel p-2" value={method} onChange={event => setMethod(event.target.value)}>
              {Object.entries(refund.receipt.methods).filter(([, available]) => available > 0)
                .map(([key, available]) => <option key={key} value={key}>{methodLabel(key)} · {money(available)}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">Valor do estorno<Input required value={refundAmount} inputMode="decimal" onChange={event => setRefundAmount(event.target.value)} /></label>
          <label className="grid gap-1 text-sm">Motivo<Input required minLength={3} maxLength={300} value={reason} onChange={event => setReason(event.target.value)} /></label>
          <label className="grid gap-1 text-sm">PIN do responsável, quando exigido<Input type="password" inputMode="numeric" value={pin} onChange={event => setPin(event.target.value)} /></label>
          {action.isError && <p role="alert" className="text-destructive">{errMsg(action.error)}</p>}
          <Button type="submit" variant="destructive" disabled={disabled || centsFromText(refundAmount) <= 0 ||
            centsFromText(refundAmount) > (refund.receipt.methods[method] ?? 0) || reason.trim().length < 3}>Registrar estorno</Button>
        </form>
      </DialogContent>
    </Dialog>}
  </>;
}
