import { toast } from "sonner";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer as PrinterIcon } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiGet } from "@/lib/api";
import { brl, errMsg, fmtDateTime, fmtTime, formatSaleQuantity, tableLabel } from "@/lib/format";
import { equalBillShares, previewBillShare } from "@/lib/bill-split";
import { groupItems } from "@/lib/group";
import { printHtml, printableWidth } from "@/lib/printTicket";
import type { GeneralSettings, Order, Printer, Table } from "@/lib/types";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
const r2 = (n: number) => Math.round(n * 100) / 100;

export default function PreBillDialog({ table, order, open, printEnabled = true, onClose, onPrinted }: { table: Table; order: Order | null; open: boolean; printEnabled?: boolean; onClose: () => void; onPrinted: () => void }) {
  const settings = useQuery({ queryKey: ["settings-general"], queryFn: () => apiGet<GeneralSettings>("/settings/general"), enabled: open });
  const printers = useQuery({ queryKey: ["printers"], queryFn: () => apiGet<Printer[]>("/printers"), enabled: open });
  const [printing, setPrinting] = useState(false);
  const [service, setService] = useState(true);
  const [grouped, setGrouped] = useState(true);
  const [showItemTimes, setShowItemTimes] = useState(false);
  const [people, setPeople] = useState(String(table.people || 1));
  const [splitMode, setSplitMode] = useState<"people" | "amount" | "percentage">("people");
  const [shareInput, setShareInput] = useState("");
  const groups = groupItems(order?.items ?? []);
  const visibleItems = (order?.items ?? []).filter((item) => !item.cancelled);
  const displayLines = grouped
    ? groups.map((g) => ({ key: g.key, quantityLabel: g.sale_unit === "un" ? `${g.qty}x` : formatSaleQuantity(g.qty, g.sale_unit), name: g.name, options: g.options, total: g.total, unit_price: g.unit_price, dates: g.lines.map((line) => line.ordered_at) }))
    : visibleItems.map((item) => ({ key: item.id, quantityLabel: item.sale_unit && item.sale_unit !== "un" ? formatSaleQuantity(item.qty, item.sale_unit) : `${item.qty}x`, name: item.name, options: item.options ?? [], total: r2(item.qty * item.unit_price), unit_price: item.unit_price, dates: [item.ordered_at] }));
  const displayTimes = (dates: (string | null | undefined)[]) =>
    showItemTimes ? dates.flatMap((date) => date ? [fmtTime(date)] : []).join(", ") : "";
  const subtotal = r2(groups.reduce((s, g) => s + g.total, 0));
  const fee = service ? r2(subtotal * 0.1) : 0;
  const total = r2(subtotal + fee);
  const shares = equalBillShares(total, Number(people));
  const share = splitMode === "people" ? null : previewBillShare(total, splitMode, shareInput);
  const equalLabel = shares.extraPeople
    ? `${shares.people - shares.extraPeople} × ${brl(shares.amount)} + ${shares.extraPeople} × ${brl(shares.extraAmount)}`
    : brl(shares.amount);
  const splitLabel = splitMode === "people"
    ? (shares.people > 1 ? `Por pessoa (${shares.people}): ${equalLabel}` : "")
    : (share ? `Parte: ${brl(share.amount)} · Restante: ${brl(share.remaining)}` : "");
  const qtyTotal = visibleItems.length;
  const pix = settings.data?.pix_key;
  const company = settings.data?.trade_name || settings.data?.company_name || "Apollo PDV";
  const shareText = [
    company, `Pré-conta · ${table.kind === "mesa" ? "Mesa" : "Comanda"} ${table.number}`,
    ...displayLines.map((line) => `${line.quantityLabel} ${line.name} · ${brl(line.total)}`),
    `Subtotal: ${brl(subtotal)}`, ...(service ? [`Serviço: ${brl(fee)}`] : []), `Total: ${brl(total)}`, splitLabel,
  ].filter(Boolean).join("\n");

  const print = async () => {
    const pr = printers.data?.find((p) => p.active && p.purpose === "caixa");
    const paper = pr?.paper ?? "80mm";
    const width = printableWidth(paper);
    const rows = displayLines.map((g) => {
      const times = displayTimes(g.dates);
      return `<tr><td>${esc(g.quantityLabel)} ${esc(g.name)}${g.options.length ? `<div class="op">${esc(g.options.join(" · "))}</div>` : ""}${times ? `<div class="op">Horário: ${esc(times)}</div>` : ""}</td><td class="r">${brl(g.unit_price)}</td><td class="r">${brl(g.total)}</td></tr>`;
    }).join("");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Pré-conta ${esc(tableLabel(table))}</title><style>
      @page { size: ${paper === "A4" ? "A4" : "auto"}; margin: 2mm; }
      body { font-family: "Courier New", monospace; width: ${width}; margin: 0; overflow-wrap: anywhere; color: #000; font-size: 12px; }
      h1 { font-size: 15px; text-align: center; margin: 0; } h2 { font-size: 18px; text-align: center; margin: 4px 0; }
      .c { text-align: center; } .r { text-align: right; white-space: nowrap; } .op { font-size: 10px; padding-left: 8px; }
      table { width: 100%; border-collapse: collapse; } td { padding: 2px 0; vertical-align: top; }
      td:first-child { overflow-wrap: anywhere; padding-right: 2mm; }
      td.r + td.r { padding-left: 1.5mm; }
      tr { break-inside: avoid; }
      .sep { border-top: 1px dashed #000; margin: 4px 0; } .tot { font-size: 16px; font-weight: bold; }
      .row { display: flex; justify-content: space-between; }
    </style></head><body>
      <h1>${esc(company)}</h1>${settings.data?.address ? `<div class="c">${esc(settings.data.address)}</div>` : ""}
      <div class="sep"></div><h2>PRÉ-CONTA · ${esc(tableLabel(table))}</h2>
      <div class="c">${table.opened_at ? `Aberta ${fmtDateTime(table.opened_at)} · ` : ""}${table.waiter_name ? `Garçom: ${esc(table.waiter_name)}` : ""}</div>
      <div class="sep"></div><table><tr><td><b>Item</b></td><td class="r"><b>Unit.</b></td><td class="r"><b>Total</b></td></tr>${rows}</table>
      <div class="sep"></div>
      <div class="row"><span>${qtyTotal} itens · Subtotal</span><span>${brl(subtotal)}</span></div>
      ${service ? `<div class="row"><span>Serviço 10% (opcional)</span><span>${brl(fee)}</span></div>` : ""}
      <div class="row tot"><span>TOTAL</span><span>${brl(total)}</span></div>
      ${splitLabel ? `<div class="row">${esc(splitLabel)}</div>` : ""}
      ${pix ? `<div class="sep"></div><div class="c">PIX: ${esc(pix)}${settings.data?.pix_holder ? `<br>${esc(settings.data.pix_holder)}` : ""}</div>` : ""}
      <div class="sep"></div><div class="c"><b>NÃO É DOCUMENTO FISCAL</b><br>Confira seu pedido antes do pagamento</div>
      <div class="c" style="font-size:10px">${fmtDateTime(new Date().toISOString())}</div>
    </body></html>`;
    setPrinting(true);
    try {
      await printHtml(html, pr?.copies ?? 1, pr);
      onPrinted();
    } catch (error) {
      toast.error(errMsg(error));
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="@container grid max-h-[94dvh] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-md border-border bg-panel p-0 sm:max-w-3xl" data-testid="prebill-dialog">
        <DialogTitle className="border-b border-border px-3 py-2 pr-12 font-heading text-base text-foreground">Pré-conta · {tableLabel(table)}</DialogTitle>
        <div className="grid min-h-0 min-w-0 gap-3 overflow-y-auto overscroll-contain p-3 @min-[31rem]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-1 self-start rounded bg-white p-3 font-mono text-[12px] text-black" data-testid="prebill-preview">
          {displayLines.map((g) => {
            const times = displayTimes(g.dates);
            return (
              <div key={g.key} className="flex justify-between gap-2 wrap-anywhere" data-testid="prebill-line">
                <span><b data-testid="prebill-line-qty">{g.quantityLabel}</b> {g.name}{g.options.length > 0 && <span className="block pl-3 text-[10px] text-zinc-600">{g.options.join(" · ")}</span>}{times && <span className="block pl-3 text-[10px] text-zinc-600">Horário: {times}</span>}</span>
                <span className="whitespace-nowrap">{brl(g.total)}</span>
              </div>
            );
          })}
          {!groups.length && <p className="text-center text-zinc-500">Sem itens</p>}
          <div className="mt-2 border-t border-dashed border-zinc-400 pt-1">
            <div className="flex justify-between"><span>{qtyTotal} itens · Subtotal</span><span data-testid="prebill-subtotal">{brl(subtotal)}</span></div>
            {service && <div className="flex justify-between"><span>Serviço 10%</span><span data-testid="prebill-service">{brl(fee)}</span></div>}
            <div className="flex justify-between text-base font-bold"><span>TOTAL</span><span data-testid="prebill-total">{brl(total)}</span></div>
            {splitLabel && <p data-testid={splitMode === "people" ? "prebill-per-person" : "prebill-split-share"}>{splitLabel}</p>}
          </div>
        </div>
        <section aria-label="Ajustes da pré-conta" className="min-w-0 space-y-2">
        <label className="flex min-h-7 items-center gap-2 text-xs text-muted-foreground"><Checkbox checked={grouped} onCheckedChange={(v) => setGrouped(!!v)} data-testid="prebill-group-checkbox" /> Agrupar produtos iguais na pré-conta (tela e impressão)</label>
        <label className="flex min-h-7 items-center gap-2 text-xs text-muted-foreground"><Checkbox checked={showItemTimes} onCheckedChange={(value) => setShowItemTimes(!!value)} /> Mostrar horário dos lançamentos</label>
        <label className="flex items-center gap-2 text-sm text-muted-foreground"><Checkbox checked={service} onCheckedChange={(v) => setService(!!v)} data-testid="prebill-service-checkbox" /> Incluir 10% de serviço</label>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label htmlFor="prebill-mode">Dividir por</Label>
            <select id="prebill-mode" value={splitMode}
              className="mt-1 h-9 w-full rounded-lg border border-border bg-elevated px-2"
              onChange={(event) => { setSplitMode(event.target.value as typeof splitMode); setShareInput(""); }}>
              <option value="people">Pessoas</option><option value="amount">Valor</option><option value="percentage">Porcentagem</option>
            </select>
          </div>
          {splitMode === "people"
            ? <div><Label htmlFor="prebill-people">Pessoas</Label><Input id="prebill-people" value={people} onChange={(e) => setPeople(e.target.value)} inputMode="numeric" className="mt-1 h-9" data-testid="prebill-people-input" /></div>
            : <div><Label htmlFor="prebill-share">{splitMode === "amount" ? "Valor (R$)" : "Porcentagem (%)"}</Label><Input id="prebill-share" value={shareInput} onChange={(e) => setShareInput(e.target.value)} inputMode="decimal" className="mt-1 h-9" /></div>}
        </div>
        {splitMode !== "people" && shareInput.trim() && !share && <p role="status" className="text-sm text-muted-foreground">Informe uma parte maior que zero e dentro do total.</p>}
        <p className="text-xs text-muted-foreground">Prévia para conferência. O recebimento é registrado no caixa.</p>
        </section>
        </div>
        <footer className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-border p-3">
        {!!groups.length && <a className="inline-flex min-h-8 max-w-full items-center justify-center rounded border border-border px-3 text-sm font-medium hover:bg-muted"
          href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer">
          Compartilhar pré-conta pelo WhatsApp
        </a>}
        {printEnabled && <Button className="h-auto min-h-9 whitespace-normal" onClick={() => void print()} disabled={!groups.length || printing} data-testid="prebill-print-button"><PrinterIcon className="size-4" /> Imprimir pré-conta</Button>}
        </footer>
      </DialogContent>
    </Dialog>
  );
}
