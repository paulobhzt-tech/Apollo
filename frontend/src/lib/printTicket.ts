import { desktop } from "@/lib/desktop";
import type { KitchenTicket, PrintAttempt, Printer } from "@/lib/types";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

export function needsPrintReview(attempt: PrintAttempt | null | undefined) {
  return attempt?.state === "indeterminate" ||
    (attempt?.state === "processing" && Date.now() - Date.parse(attempt.started_at) >= 300_000);
}

export function printStatusLabel(attempt: PrintAttempt | null | undefined, printed: boolean) {
  if (needsPrintReview(attempt)) return "Conferência necessária";
  if (attempt?.state === "processing") return "Em processamento";
  if (attempt?.state === "spooler_accepted") return "Aceito pelo spooler";
  if (attempt?.state === "operator_confirmed") return "Conferido no papel";
  return printed ? "Envio registrado" : "Aguardando impressão";
}

export function printableWidth(paper: Printer["paper"]) {
  if (paper === "A4") return "190mm";
  return paper === "58mm" ? "48mm" : "72mm";
}

/** Ticket HTML for one environment (only that environment's printable items). */
export function ticketHtml(t: KitchenTicket, station: string, envLabel: string, paper: Printer["paper"] = "80mm", reprint = false) {
  const items = t.items.filter((i) => i.station === station && i.print_ticket !== false);
  const width = printableWidth(paper);
  const time = new Date(t.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const rows = items.map((i) => `
    <div class="it"><b>${i.qty}x ${esc(i.name)}</b>
      ${i.options.map((o) => `<div class="op">&gt; ${esc(o)}</div>`).join("")}
      ${i.customer_name ? `<div class="op">Cliente: ${esc(i.customer_name)}</div>` : ""}
      ${i.notes ? `<div class="ob">OBS: ${esc(i.notes)}</div>` : ""}
    </div>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(envLabel)} #${t.order_number}</title><style>
    @page { size: ${paper === "A4" ? "A4" : "auto"}; margin: 2mm; }
    body { font-family: "Courier New", monospace; width: ${width}; margin: 0; display: flow-root; overflow-wrap: anywhere; color: #000; font-size: 13px; }
    h1 { font-size: 18px; margin: 0; text-align: center; text-transform: uppercase; }
    h2 { font-size: 20px; margin: 4px 0; text-align: center; }
    .meta { text-align: center; font-size: 12px; border-bottom: 1px dashed #000; padding-bottom: 4px; }
    .it { padding: 5px 0; border-bottom: 1px dashed #000; font-size: 15px; }
    .op { font-size: 13px; padding-left: 10px; font-weight: bold; }
    .ob { font-size: 13px; padding-left: 10px; text-decoration: underline; }
  </style></head><body><h1>${esc(envLabel)}</h1><h2>${esc(t.label)}</h2>
  <div class="meta">Pedido #${t.order_number} · ${time}${reprint ? " · REIMPRESSÃO" : ""}</div>${rows}<p style="text-align:center;font-size:11px">Apollo PDV</p></body></html>`;
}

/** Desktop app: silent print straight to the chosen Windows printer. Browser: hidden iframe (print dialog unless --kiosk-printing). */
export async function printHtml(html: string, copies = 1, printer?: Pick<Printer, "device_name" | "paper" | "economic">): Promise<void> {
  const d = desktop();
  if (d) {
    const r = await d.print({ html, deviceName: printer?.device_name || undefined, copies, paper: printer?.paper, ...(printer?.economic ? { economic: true } : {}) });
    if (!r.ok) throw new Error(r.error || "Falha na impressão");
    return;
  }
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    frame.setAttribute("data-testid", "print-frame");
    document.body.appendChild(frame);
    const doc = frame.contentDocument!;
    doc.open();
    const head = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(html)?.[1] ?? "";
    const body = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html)?.[1] ?? html;
    const count = Math.max(1, Math.min(5, Math.trunc(copies) || 1));
    const pages = Array.from({ length: count }, () => `<div class="apollo-print-copy">${body}</div>`).join("");
    doc.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">${head}
      <style>.apollo-print-copy + .apollo-print-copy { break-before: page; }</style></head><body>${pages}</body></html>`);
    doc.close();
    setTimeout(() => {
      try {
        const target = frame.contentWindow;
        if (!target || typeof target.print !== "function") throw new Error("Impressão indisponível neste navegador");
        target.focus();
        target.print();
      } catch (err) {
        frame.remove();
        reject(err instanceof Error ? err : new Error("Falha ao imprimir ticket"));
        return;
      }
      // Browser print() returning proves only that the dialog was requested.
      // It cannot confirm paper output or distinguish a cancelled dialog.
      setTimeout(() => { frame.remove(); resolve(); }, 500);
    }, 250);
  });
}
