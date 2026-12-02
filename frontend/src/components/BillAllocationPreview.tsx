import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiPost } from "@/lib/api";
import { brl, errMsg } from "@/lib/format";
import type { OrderItem, Table } from "@/lib/types";

type Mode = "equal" | "percentage" | "amount";

type Allocation = {
  total_cents: number;
  shares_cents: number[];
  revision: string;
};

function parseHundredths(text: string): number | null {
  const match = /^(\d{1,10})(?:[,.](\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

export default function BillAllocationPreview({ table, items, offline, onCreated }: { table: Table; items: OrderItem[]; offline: boolean; onCreated: (orderId: string) => void }) {
  const [mode, setMode] = useState<Mode>("equal");
  const [itemId, setItemId] = useState("");
  const [people, setPeople] = useState<string[]>(() => Array(Math.max(2, Math.min(50, table.customers?.length ?? 0))).fill(""));
  const calculation = useMutation({
    mutationFn: (values: number[]) => apiPost<Allocation>(`/tables/${table.id}/bill-allocation/preview`, {
      mode, item_id: itemId || null, expected_order_id: table.order_id, values,
    }),
  });
  const create = useMutation({
    mutationFn: (preview: Allocation) => apiPost<{ order_id: string }>(`/tables/${table.id}/bill-division`, {
      mode, expected_revision: preview.revision, expected_total_cents: preview.total_cents,
      participants: people.map((text, index) => ({ name: table.customers?.[index] ?? `Pessoa ${index + 1}`,
        value: mode === "equal" ? 0 : parseHundredths(text) })),
    }),
    onSuccess: (result) => onCreated(result.order_id),
  });
  const values = people.map((value) => mode === "equal" ? 0 : parseHundredths(value));
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!offline && !calculation.isPending && values.every(value => value !== null)) calculation.mutate(values);
  }

  return (
    <form onSubmit={submit} className="min-h-0 space-y-3 overflow-y-auto bg-elevated p-4" aria-label="Simular rateio">
      <p className="text-sm text-muted-foreground">Calcule as cotas antes de confirmar. A comanda fica bloqueada para alterações após criar a divisão.</p>
      <fieldset disabled={calculation.isPending || create.isPending} className="min-w-0 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">Dividir por
            <select className="rounded border border-border bg-panel p-2" value={mode}
              onChange={(event) => { setMode(event.target.value as Mode); calculation.reset(); }}>
              <option value="equal">Partes iguais</option>
              <option value="percentage">Percentual</option>
              <option value="amount">Valor personalizado</option>
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-sm">Consumo
            <select className="min-w-0 rounded border border-border bg-panel p-2" value={itemId}
              onChange={(event) => { setItemId(event.target.value); calculation.reset(); }}>
              <option value="">Comanda inteira</option>
              {items.filter(item => !item.cancelled).map(item => <option value={item.id} key={item.id}>{item.name} · {item.qty}</option>)}
            </select>
          </label>
        </div>
        <ol className="divide-y divide-border rounded border border-border bg-panel">
          {people.map((value, index) => {
            const name = table.customers?.[index] ?? `Pessoa ${index + 1}`;
            const share = calculation.data?.shares_cents[index];
            return <li key={index} className="flex flex-wrap items-center justify-between gap-2 p-2">
              <span className="min-w-0 text-sm wrap-anywhere">{name}</span>
              {mode !== "equal" && <Input className="w-28" inputMode="decimal" value={value}
                aria-label={`${mode === "amount" ? "Valor" : "Percentual"} de ${name}`}
                onChange={(event) => { setPeople(old => old.map((previous, row) => row === index ? event.target.value : previous)); calculation.reset(); }} />}
              {share !== undefined && <strong className="text-sm tabular-nums">{brl(share / 100)}</strong>}
            </li>;
          })}
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={people.length >= 50}
            onClick={() => { setPeople(old => [...old, ""]); calculation.reset(); }}>Adicionar pessoa</Button>
          <Button type="button" variant="outline" disabled={people.length <= 2}
            onClick={() => { setPeople(old => old.slice(0, -1)); calculation.reset(); }}>Remover última pessoa</Button>
          <Button type="submit" disabled={offline || values.some(value => value === null)}>Calcular cotas</Button>
        </div>
      </fieldset>
      {calculation.isError && <p role="alert" className="text-sm text-destructive">{errMsg(calculation.error)}</p>}
      {create.isError && <p role="alert" className="text-sm text-destructive">{errMsg(create.error)}</p>}
      {calculation.data && <p role="status" className="flex justify-between rounded bg-muted p-3 text-sm">
        <span>Total distribuído na prévia</span><strong>{brl(calculation.data.total_cents / 100)}</strong>
      </p>}
      {!itemId && calculation.data && <Button type="button" disabled={offline || create.isPending || calculation.isPending}
        onClick={() => { if (calculation.data) create.mutate(calculation.data); }}>Confirmar divisão da comanda</Button>}
    </form>
  );
}
