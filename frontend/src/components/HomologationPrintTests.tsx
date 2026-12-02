import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import { desktop } from "@/lib/desktop";
import { printHtml, ticketHtml } from "@/lib/printTicket";
import type { KitchenTicket, Printer } from "@/lib/types";

type PrintTest = "print" | "cut" | "copies" | "sectors" | "recovery";

const actions: Record<PrintTest, string> = {
  print: "Imprimir amostra",
  cut: "Testar corte",
  copies: "Testar duas vias",
  sectors: "Testar setores",
  recovery: "Verificar recuperação",
};

async function sample(printer: Printer, label: string) {
  const timestamp = new Date().toISOString();
  const ticket: KitchenTicket = {
    id: "sample", order_id: "sample", order_number: 0, label, source: "pdv", status: "novo",
    printed: [], created_at: timestamp, updated_at: timestamp,
    items: [{ name: "Amostra sem valor comercial", qty: 1, notes: "", options: [],
      station: printer.purpose, print_ticket: true }],
  };
  await printHtml(ticketHtml(ticket, printer.purpose, printer.purpose, printer.paper), 1, printer);
}

export default function HomologationPrintTests() {
  const bridge = desktop();
  const [printerId, setPrinterId] = useState("");
  const printers = useQuery({
    queryKey: ["printers"],
    queryFn: () => apiGet<Printer[]>("/printers"),
    enabled: !!bridge,
  });
  const thermal = (printers.data ?? []).filter(printer => printer.active && printer.device_name && printer.paper !== "A4");
  const selected = thermal.find(printer => printer.id === printerId);
  const sectors = thermal.filter(printer => printer.purpose !== "caixa");
  const multipleSectors = new Set(sectors.map(printer => printer.purpose)).size > 1;
  const run = useMutation({
    mutationFn: async (action: PrintTest) => {
      if (!bridge) throw new Error("Abra o aplicativo Apollo para Windows.");
      const destinations = action === "sectors" ? sectors : selected ? [selected] : [];
      if (!destinations.length) throw new Error("Selecione uma fila térmica de teste.");
      const queues = await bridge.printers();
      for (const printer of destinations) {
        if (!queues.some(queue => queue.name === printer.device_name)) {
          throw new Error(`Fila indisponível no Windows: ${printer.device_name}.`);
        }
      }
      for (const printer of destinations) {
        if (action === "copies") {
          await sample(printer, "Homologação · Via 1 de 2");
          await sample(printer, "Homologação · Via 2 de 2");
        } else {
          await sample(printer, `Homologação · ${actions[action]}`);
        }
      }
      return "Envio ao driver concluído. Confira a saída no papel antes de registrar o resultado.";
    },
  });

  return <section aria-label="Testes de impressão" className="space-y-3 rounded-lg border p-4">
    <h2 className="font-semibold">Testes de impressão no desktop</h2>
    <p className="text-sm">Ative o corte automático no driver para testar o corte. Para verificar a retomada, reconecte a impressora e envie uma amostra. Confira a fila original e o papel separadamente.</p>
    {!bridge && <p className="text-sm text-muted-foreground">Abra a central no aplicativo Apollo para Windows para enviar as amostras.</p>}
    {bridge && <>
      {printers.isError && <p role="alert">Falha ao carregar as impressoras de teste.</p>}
      <label className="grid max-w-sm gap-1 text-sm">Fila térmica
        <select className="rounded-md border bg-background p-2" value={printerId} disabled={run.isPending}
          onChange={event => { setPrinterId(event.target.value); run.reset(); }}>
          <option value="">Selecione uma fila de teste</option>
          {thermal.map(printer => <option key={printer.id} value={printer.id}>{printer.name} ({printer.paper})</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        {(Object.entries(actions) as [PrintTest, string][]).map(([action, label]) =>
          <Button key={action} variant="outline" disabled={run.isPending || (action === "sectors" ? !multipleSectors : !selected)}
            onClick={() => run.mutate(action)}>{label}</Button>)}
      </div>
      {run.isPending && <p role="status" className="text-sm">Enviando amostras…</p>}
      {run.isSuccess && <p role="status" className="text-sm">{run.data}</p>}
      {run.isError && <p role="alert" className="text-sm">{run.error.message} Confira os trabalhos já enviados antes de repetir.</p>}
    </>}
  </section>;
}
