import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowDownToLine, ClipboardList, Plus } from "lucide-react";
import { toast } from "sonner";
import AppShell, { useWorkspaceFocus, PageHeader, Stat } from "@/components/AppShell";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { brl, errMsg, fmtDateTime, uid } from "@/lib/format";
import { useMe } from "@/lib/auth";
import { queryClient } from "@/lib/queryClient";
import type { Ingredient, IngredientIn, StockMove, Unit, Product, Supplier } from "@/lib/types";
import { cn } from "@/lib/utils";
import { catalogNumber, formatCurrencyTyping, ingredientValues } from "@/lib/catalog-form";

const UNITS: Unit[] = ["kg", "g", "L", "ml", "un"];
const dateBR = (iso?: string | null) => iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso || "—";
const MOVE_LABEL: Record<StockMove["type"], string> = { entrada: "Entrada", saida: "Saída", ajuste: "Ajuste/Inventário", venda: "Baixa por venda", estorno: "Estorno", perda: "Perda / Descarte" };
const inv = () => { void queryClient.invalidateQueries({ queryKey: ["inventory-forecast"] }); void queryClient.invalidateQueries({ queryKey: ["inventory-replenishment"] }); void queryClient.invalidateQueries({ queryKey: ["ingredients"] }); void queryClient.invalidateQueries({ queryKey: ["stock-moves"] }); };

type ProductionBatch = {
  id: string; production_type?: "espetinho" | "porcao"; ingredient_id: string; product_id?: string; ingredient_name: string; kg: number; units: number;
  purchase_cost: number; extra_cost: number; total_cost: number; cost_per_unit: number;
  units_per_kg: number; note: string; created_at: string;
};

function ProductionBatchForm({ ingredients, products, onSaved }: { ingredients: Ingredient[]; products: Product[]; onSaved: () => void }) {
  const [productionType, setProductionType] = useState<"espetinho" | "porcao">("espetinho");
  const [ingredientId, setIngredientId] = useState("");
  const [productId, setProductId] = useState("none");
  const [kg, setKg] = useState("20");
  const [units, setUnits] = useState("180");
  const [purchaseCost, setPurchaseCost] = useState("");
  const [extraCost, setExtraCost] = useState("0");
  const [note, setNote] = useState("");
  const num = (v: string) => catalogNumber(v) ?? NaN;
  const total = num(purchaseCost) + num(extraCost);
  const count = num(units);
  const valid = ingredients.some((ingredient) => ingredient.id === ingredientId && ingredient.unit === "kg") && Number.isFinite(num(kg)) && num(kg) > 0 && Number.isInteger(count) && count > 0 &&
    Number.isFinite(total) && num(purchaseCost) >= 0 && num(extraCost) >= 0;
  const save = useMutation({
    mutationFn: () => apiPost<ProductionBatch>("/production/batches", {
      production_type: productionType, ingredient_id: ingredientId, product_id: productId === "none" ? null : productId, kg: num(kg), units: count,
      purchase_cost: num(purchaseCost), extra_cost: num(extraCost), note,
    }),
    onSuccess: () => { toast.success("Lote registrado"); onSaved(); setPurchaseCost(""); setNote(""); },
    onError: (e) => toast.error(errMsg(e)),
  });
  return <div className="space-y-3 rounded-2xl border border-white/10 bg-panel p-4" data-testid="production-batch-form">
    <h3 className="font-semibold text-white">Produção por lote · espetinhos e porções</h3>
    <div><Label>Tipo de produção</Label><Select value={productionType} onValueChange={(v) => setProductionType(v as "espetinho" | "porcao")}><SelectTrigger data-testid="batch-production-type"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="espetinho">Espetinhos</SelectItem><SelectItem value="porcao">Porções</SelectItem></SelectContent></Select></div>
    <p className="text-xs text-zinc-400">Registre a produção e calcule o custo por unidade. Este registro não movimenta o estoque automaticamente.</p>
    <Select value={ingredientId} onValueChange={setIngredientId}><SelectTrigger data-testid="batch-ingredient"><SelectValue placeholder="Selecione o insumo em kg" /></SelectTrigger><SelectContent>
      {ingredients.filter((i) => i.unit === "kg").map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}
    </SelectContent></Select>
    <div><Label>Produto de venda (opcional: atualizar custo da ficha)</Label><Select value={productId} onValueChange={setProductId}><SelectTrigger data-testid="batch-product"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Não atualizar custo de produto</SelectItem>{products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent></Select><p className="mt-1 text-xs text-zinc-400">Ao vincular, o custo unitário calculado substitui o custo manual do produto. Inclua todos os custos do lote para evitar subestimar o preço.</p></div>
    <div className="grid grid-cols-2 gap-3">
      <div><Label>Quilos utilizados</Label><Input value={kg} onChange={(e) => setKg(e.target.value)} inputMode="decimal" placeholder="20" /></div>
      <div><Label>{productionType === "porcao" ? "Porções produzidas" : "Espetinhos produzidos"}</Label><Input value={units} onChange={(e) => setUnits(e.target.value)} inputMode="numeric" placeholder="180" /></div>
      <div><Label>Valor pago pelo insumo (R$)</Label><Input value={purchaseCost} onChange={(e) => setPurchaseCost(e.target.value)} inputMode="decimal" placeholder="Ex.: 600,00" /></div>
      <div><Label>Outros custos (R$)</Label><Input value={extraCost} onChange={(e) => setExtraCost(e.target.value)} inputMode="decimal" placeholder="0,00" /></div>
    </div>
    <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Observações do lote (opcional)" />
    <div className="grid grid-cols-3 gap-2 text-sm"><div>Rendimento<br/><strong>{num(kg) > 0 && count > 0 ? (count / num(kg)).toFixed(2) : "0"} un./kg</strong></div>
      <div>Custo total<br/><strong>{Number.isFinite(total) ? brl(total) : "—"}</strong></div>
      <div>{productionType === "porcao" ? "Custo por porção" : "Custo por espetinho"}<br/><strong>{count > 0 && Number.isFinite(total) ? brl(total / count) : "—"}</strong></div></div>
    <Button disabled={!valid || save.isPending} onClick={() => save.mutate()} data-testid="batch-save">Registrar produção</Button>
  </div>;
}

type Purchase = {
  id: string; supplier_id: string; supplier_name: string; ingredient_id: string; ingredient_name: string;
  qty: number; remaining_qty?: number; unit: Unit; unit_cost: number;
  input_unit?: Unit | "pacote" | "caixa" | "barril" | null; input_qty?: number | null; total_cost: number; expiry_date?: string | null;
  lot_number: string; note: string; created_at: string; product_name?: string; manufactured_on?: string | null;
};
type ExpiryPurchase = Purchase & { days_to_expiry: number };

function PurchasePanel({ ingredients, products, onSaved }: { ingredients: Ingredient[]; products: Product[]; onSaved: () => void }) {
  const suppliers = useQuery({ queryKey: ["suppliers"], queryFn: () => apiGet<Supplier[]>("/suppliers") });
  const purchases = useQuery({ queryKey: ["purchases"], queryFn: () => apiGet<Purchase[]>("/purchases") });
  const expiry = useQuery({ queryKey: ["purchase-expiry"], queryFn: () => apiGet<ExpiryPurchase[]>("/purchases/expiry") });
  const [supplierId, setSupplierId] = useState("");
  const [ingredientId, setIngredientId] = useState("");
  const [productId, setProductId] = useState("");
  const [qty, setQty] = useState("");
  const [purchaseUnit, setPurchaseUnit] = useState<{ ingredientId: string; unit: Unit | "pacote" | "caixa" | "barril" }>();
  const [packageQty, setPackageQty] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [freightCost, setFreightCost] = useState("0,00");
  const [taxCost, setTaxCost] = useState("0,00");
  const [billDueDate, setBillDueDate] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [manufacturedOn, setManufacturedOn] = useState("");
  const purchaseAttempt = useRef<{ payload: string; reference: string } | null>(null);
  const [lotNumber, setLotNumber] = useState("");
  const [note, setNote] = useState("");
  const quantity = catalogNumber(qty);
  const unitPrice = catalogNumber(unitCost);
  const freight = catalogNumber(freightCost);
  const taxes = catalogNumber(taxCost);
  const amount = quantity !== null && unitPrice !== null && freight !== null && taxes !== null ? quantity * unitPrice + freight + taxes : NaN;
  const supplierExists = suppliers.data?.some((supplier) => supplier.id === supplierId);
  const selected = ingredients.find((ingredient) => ingredient.id === ingredientId);
  const inputUnit = purchaseUnit?.ingredientId === ingredientId ? purchaseUnit?.unit : selected?.unit;
  const packaged = inputUnit === "pacote" || inputUnit === "caixa" || inputUnit === "barril";
  const packageContent = catalogNumber(packageQty);
  const compatibleUnits = selected?.unit === "kg" || selected?.unit === "g" ? ["kg", "g"]
    : selected?.unit === "L" || selected?.unit === "ml" ? ["L", "ml"] : ["un"];
  let baseQuantity = quantity ?? 0;
  if (packaged) baseQuantity *= packageContent ?? 0;
  else if (inputUnit !== selected?.unit) baseQuantity *= inputUnit === "g" || inputUnit === "ml" ? 0.001 : 1000;
  const quantityValid = quantity !== null && Number.isFinite(baseQuantity) && Math.round(baseQuantity * 10000) > 0 &&
    (!packaged || (Number.isInteger(quantity) && packageContent !== null && packageContent > 0)) &&
    (selected?.unit !== "un" || Number.isInteger(baseQuantity));
  const linkedProduct = products.find((product) => product.id === productId);
  const validLink = !productId || (!!selected && linkedProduct?.stock_ingredient_id === selected.id && linkedProduct.sale_unit === selected.unit);
  const validDates = !manufacturedOn || !expiryDate || manufacturedOn <= expiryDate;
  const today = new Date();
  const localToday = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const expiredLot = !!expiryDate && expiryDate < localToday;
  const valid = supplierExists && selected && quantityValid && validLink && validDates && !expiredLot &&
    unitPrice !== null && unitPrice >= 0 && freight !== null && freight >= 0 && taxes !== null && taxes >= 0 && Number.isFinite(amount);
  const save = useMutation({
    mutationFn: (values: { qty: number; unit_cost: number }) => {
      const body = { supplier_id: supplierId, ingredient_id: ingredientId, product_id: productId || null, ...values,
        input_unit: inputUnit !== selected?.unit ? inputUnit : undefined, package_qty: packaged ? packageContent : undefined,
        manufactured_on: manufacturedOn || null, expiry_date: expiryDate || null,
        freight_cost: freight, tax_cost: taxes, bill_due_date: billDueDate || null,
        lot_number: lotNumber.trim(), note: note.trim() };
      const payload = JSON.stringify(body);
      if (purchaseAttempt.current?.payload !== payload) {
        purchaseAttempt.current = { payload, reference: uid() };
      }
      return apiPost<Purchase>("/purchases", { ...body, client_ref: purchaseAttempt.current.reference });
    },
    onSuccess: () => {
      purchaseAttempt.current = null;
      toast.success("Compra registrada e estoque atualizado");
      setQty(""); setUnitCost(""); setFreightCost("0,00"); setTaxCost("0,00"); setBillDueDate(""); setLotNumber(""); setNote(""); setExpiryDate(""); setManufacturedOn("");
      void purchases.refetch(); void expiry.refetch(); onSaved();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  return <div className="space-y-4">
    <form className="min-w-0 space-y-3 rounded-2xl border border-border bg-panel p-4" onSubmit={(event) => {
      event.preventDefault();
      if (valid && quantity !== null && unitPrice !== null && !save.isPending) save.mutate({ qty: quantity, unit_cost: unitPrice });
    }}>
      <h3 className="font-semibold text-white">Registrar compra</h3>
      <p className="text-xs text-zinc-400">A compra acrescenta a quantidade ao estoque e atualiza o custo médio ponderado do insumo. Não registre a mesma entrada novamente em Movimentações.</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div><Label htmlFor="purchase-supplier">Fornecedor</Label><Select value={supplierId} onValueChange={setSupplierId}><SelectTrigger id="purchase-supplier" data-testid="purchase-supplier"><SelectValue placeholder="Selecione fornecedor" /></SelectTrigger><SelectContent>{(suppliers.data ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select></div>
        <label className="block text-sm">Produto acabado
          <select className="mt-1 block w-full rounded border border-white/15 bg-background p-2" value={productId}
            onChange={(event) => {
              const id = event.target.value;
              setProductId(id);
              setIngredientId(products.find((product) => product.id === id)?.stock_ingredient_id ?? "");
            }}>
            <option value="">Compra de insumo</option>
            {products.filter((product) => product.stock_ingredient_id).map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
          </select>
        </label>
        <div><Label htmlFor="purchase-ingredient">Item de estoque</Label><Select disabled={!!productId} value={ingredientId} onValueChange={setIngredientId}><SelectTrigger id="purchase-ingredient" data-testid="purchase-ingredient"><SelectValue placeholder="Selecione insumo" /></SelectTrigger><SelectContent>{ingredients.map((i) => <SelectItem key={i.id} value={i.id}>{i.name} ({i.unit})</SelectItem>)}</SelectContent></Select></div>
        {selected && <label className="block text-sm">Unidade da compra
          <select className="mt-1 block w-full rounded border border-white/15 bg-background p-2" value={inputUnit}
            onChange={(event) => { setPurchaseUnit({ ingredientId, unit: event.target.value as Unit | "pacote" | "caixa" | "barril" }); setPackageQty(""); }}>
            {[...compatibleUnits, "pacote", "caixa", ...(selected?.unit === "L" || selected?.unit === "ml" ? ["barril"] : [])].map((unit) => <option key={unit} value={unit}>{unit}</option>)}
          </select>
        </label>}
        {packaged && <div><Label htmlFor="purchase-package-qty">Conteúdo por {inputUnit} ({selected?.unit})</Label>
          <Input id="purchase-package-qty" inputMode="decimal" value={packageQty} onChange={(event) => setPackageQty(event.target.value)} />
        </div>}
        <div><Label htmlFor="purchase-qty">Quantidade {inputUnit ? "(" + inputUnit + ")" : ""}</Label><Input id="purchase-qty" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="20" /></div>
        <div><Label htmlFor="purchase-cost">Preço por {inputUnit ?? "unidade"} (R$)</Label><div className="relative"><span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">R$</span><Input id="purchase-cost" className="pl-10" inputMode="decimal" value={unitCost} onChange={(e) => setUnitCost(formatCurrencyTyping(e.target.value))} placeholder="32,00" /></div></div>
        <div><Label htmlFor="purchase-freight">Frete (R$)</Label><div className="relative"><span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">R$</span><Input id="purchase-freight" className="pl-10" data-testid="purchase-freight" inputMode="decimal" value={freightCost} onChange={(e) => setFreightCost(formatCurrencyTyping(e.target.value))} /></div></div>
        <div><Label htmlFor="purchase-taxes">Impostos (R$)</Label><div className="relative"><span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">R$</span><Input id="purchase-taxes" className="pl-10" data-testid="purchase-taxes" inputMode="decimal" value={taxCost} onChange={(e) => setTaxCost(formatCurrencyTyping(e.target.value))} /></div></div>
        <div><Label htmlFor="purchase-bill-due">Vencimento do boleto (dia/mês/ano, opcional)</Label><Input id="purchase-bill-due" data-testid="purchase-bill-due" type="date" value={billDueDate} onChange={(e) => setBillDueDate(e.target.value)} /></div>
        <div><Label htmlFor="purchase-made">Data de fabricação (dia/mês/ano)</Label><Input id="purchase-made" type="date" value={manufacturedOn} onChange={(event) => setManufacturedOn(event.target.value)} /></div>
        <div><Label htmlFor="purchase-expiry">Validade do lote (dia/mês/ano)</Label><Input id="purchase-expiry" type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} /></div>
        <div><Label htmlFor="purchase-lot">Número do lote</Label><Input id="purchase-lot" value={lotNumber} onChange={(e) => setLotNumber(e.target.value)} placeholder="Opcional" /></div>
      </div>
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Observações / nota fiscal (opcional)" />
      {suppliers.isError && <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">Não foi possível carregar os fornecedores. <Button type="button" variant="outline" size="xs" onClick={() => void suppliers.refetch()}>Tentar novamente</Button></p>}
      {suppliers.isSuccess && !suppliers.data.length && <p className="text-sm text-zinc-400">Cadastre um fornecedor antes de registrar a compra.</p>}
      {!ingredients.length && <p className="text-sm text-zinc-400">Cadastre um insumo antes de registrar a compra.</p>}
      {((qty && (quantity === null || quantity <= 0)) || (unitCost && (unitPrice === null || unitPrice < 0))) &&
        <p role="status" className="text-sm text-amber-800 dark:text-amber-300">Informe uma quantidade maior que zero e um preço unitário válido. Use vírgula ou ponto para decimais.</p>}
      {!!qty && selected?.unit === "un" && quantity !== null && !Number.isInteger(quantity) && <p role="status" className="text-sm text-muted-foreground">Compras por unidade exigem uma quantidade inteira.</p>}
      {!validDates && <p role="status" className="text-sm text-muted-foreground">A fabricação deve ser anterior ou igual à validade.</p>}
      {expiredLot && <p role="alert" data-testid="purchase-expired-warning" className="text-sm text-amber-800 dark:text-amber-300">A validade informada já passou. Esta compra não pode ser registrada com lote vencido. Corrija a data ou confira o fornecedor.</p>}
      {!validLink && <p role="status" className="text-sm text-muted-foreground">O produto selecionado precisa de um item de estoque na mesma unidade.</p>}
      <p className="text-xs text-muted-foreground">Frete e impostos são incorporados ao custo médio do estoque. O vencimento do boleto é apenas informativo; nenhuma cobrança é criada automaticamente.</p>
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm">{valid && inputUnit !== selected?.unit && <>Entrada no estoque: {Number(baseQuantity.toFixed(4))} {selected?.unit} · </>}Custo total: <strong>{Number.isFinite(amount) ? brl(amount) : "—"}</strong></span><Button type="submit" className="h-11" disabled={!valid || save.isPending} data-testid="purchase-save">{save.isPending ? "Registrando…" : "Registrar compra"}</Button></div>
    </form>
    <div className="rounded-2xl border border-amber-400/20 bg-panel p-4">
      <h3 className="mb-2 font-semibold text-amber-800 dark:text-amber-200">Validades próximas (até 7 dias) e vencidas</h3>
      <p className="mb-3 text-xs text-zinc-400">Os alertas consideram a data de validade dos lotes com saldo.</p>
      {expiry.isError ? <p role="alert" className="text-sm text-destructive">Não foi possível consultar a validade dos lotes.</p> : (expiry.data ?? []).length === 0 ? <p className="text-sm text-zinc-400">Nenhum lote com alerta.</p> : <ul className="space-y-2 text-sm">{(expiry.data ?? []).map((p) => <li key={p.id} className="flex flex-wrap justify-between gap-2"><span>{p.ingredient_name} · {p.supplier_name} · lote {p.lot_number || "não informado"}</span><strong className={p.days_to_expiry < 0 ? "text-red-700 dark:text-red-300" : "text-amber-800 dark:text-amber-200"}>{p.days_to_expiry < 0 ? "Vencido" : p.days_to_expiry === 0 ? "Vence hoje" : "Vence em " + p.days_to_expiry + " dias"} ({dateBR(p.expiry_date)})</strong></li>)}</ul>}
    </div>
    {purchases.isError && <p role="alert" className="text-sm text-destructive">Não foi possível carregar o histórico de compras.</p>}
    <div className="rounded-2xl border border-white/5 bg-panel"><Table stacked><TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Fornecedor</TableHead><TableHead>Insumo</TableHead><TableHead>Qtd.</TableHead><TableHead>Custo un.</TableHead><TableHead>Total</TableHead><TableHead>Validade</TableHead></TableRow></TableHeader><TableBody>{(purchases.data ?? []).map((p) => <TableRow key={p.id}><TableCell label="Data">{fmtDateTime(p.created_at)}</TableCell><TableCell label="Fornecedor">{p.supplier_name}</TableCell><TableCell label="Insumo">{p.product_name || p.ingredient_name}</TableCell><TableCell label="Quantidade">{p.qty} {p.unit}{p.input_unit && p.input_qty != null && <span className="block text-xs text-muted-foreground">Compra: {p.input_qty} {p.input_unit}</span>}</TableCell><TableCell label="Custo unitário">{brl(p.unit_cost)}</TableCell><TableCell label="Total">{brl(p.total_cost)}</TableCell><TableCell label="Validade">{dateBR(p.expiry_date)}</TableCell></TableRow>)}</TableBody></Table></div>
  </div>;
}

type InventoryCount = { id: string; ingredient_id: string; counted_qty: number; previous_qty: number; difference: number; note: string; created_at: string };
function inventoryQuantity(value: string, unit?: Unit): number | null {
  const quantity = catalogNumber(value);
  if (quantity === null || quantity < 0 || (unit === "un" && !Number.isInteger(quantity))) return null;
  return quantity;
}

function InventoryPanel({ ingredients, onSaved }: { ingredients: Ingredient[]; onSaved: () => void }) {
  const counts = useQuery({ queryKey: ["inventory-counts"], queryFn: () => apiGet<InventoryCount[]>("/inventory/counts") });
  const lots = useQuery({ queryKey: ["inventory-lots"], queryFn: () => apiGet<Purchase[]>("/inventory/lots") });
  const [lotQty, setLotQty] = useState<Record<string, string>>({});
  const [ingredientId, setIngredientId] = useState("");
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const current = ingredients.find((i) => i.id === ingredientId);
  const counted = inventoryQuantity(qty, current?.unit);
  const save = useMutation({
    mutationFn: () => apiPost<InventoryCount>("/inventory/counts", { ingredient_id: ingredientId, counted_qty: counted, note }),
    onSuccess: () => { toast.success("Inventário registrado"); setQty(""); setNote(""); void counts.refetch(); onSaved(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const countLot = useMutation({ mutationFn: ({ id, qty }: { id: string; qty: number }) => apiPost("/inventory/lots/count", { purchase_id: id, counted_qty: qty }), onSuccess: () => { toast.success("Lote conferido"); void lots.refetch(); onSaved(); }, onError: (e) => toast.error(errMsg(e)) });
  return <div className="space-y-4">
    <div className="rounded-2xl border border-white/5 bg-panel p-4 space-y-3">
      <h3 className="font-semibold">Conferência física do estoque</h3>
      <p className="text-xs text-amber-800 dark:text-amber-200">Ajusta o estoque total do insumo. A conciliação de saldos por lote deve ser feita separadamente.</p>
      <Select value={ingredientId} onValueChange={setIngredientId}><SelectTrigger><SelectValue placeholder="Selecione o insumo" /></SelectTrigger><SelectContent>{ingredients.map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}</SelectContent></Select>
      {current && <p className="text-sm">Estoque registrado: {current.stock} {current.unit}</p>}
      <div><Label>Quantidade contada fisicamente</Label><Input value={qty} onChange={(e) => setQty(e.target.value)} inputMode={current?.unit === "un" ? "numeric" : "decimal"} /></div>
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Motivo / observação" />
      {current && counted !== null && <p className="text-sm">Diferença: {(counted - current.stock).toFixed(3)} {current.unit}</p>}
      <Button disabled={!current || counted === null || save.isPending} onClick={() => save.mutate()}>Registrar contagem</Button>
    </div>
    <div className="space-y-3 rounded-2xl border border-white/5 bg-panel p-4">
      <h3 className="font-semibold">Conferência por lote</h3>
      <p className="text-xs text-zinc-400">Informe o saldo físico de cada lote. A diferença ajusta também o estoque geral.</p>
      {(lots.data ?? []).map((lot) => {
        const quantity = inventoryQuantity(lotQty[lot.id] ?? "", lot.unit);
        return <div key={lot.id} className="flex flex-wrap items-center gap-2 border-b border-white/5 pb-2 text-sm">
          <span className="min-w-44">{lot.ingredient_name} · {lot.lot_number || lot.id.slice(0, 8)} · saldo {lot.remaining_qty ?? 0} {lot.unit}</span>
          <Input className="w-28" inputMode={lot.unit === "un" ? "numeric" : "decimal"} placeholder="Contagem" value={lotQty[lot.id] ?? ""} onChange={(e) => setLotQty((prev) => ({ ...prev, [lot.id]: e.target.value }))} />
          <Button size="sm" variant="outline" disabled={countLot.isPending || quantity === null} onClick={() => {
            if (quantity !== null) countLot.mutate({ id: lot.id, qty: quantity });
          }}>Conferir lote</Button>
        </div>;
      })}
    </div>
    <div className="rounded-2xl border border-white/5 bg-panel p-4"><h3 className="mb-2 font-semibold">Histórico de inventário</h3>
      {(counts.data ?? []).map((i) => <p key={i.id} className="border-b border-white/5 py-2 text-sm">{fmtDateTime(i.created_at)} · {ingredients.find((x) => x.id === i.ingredient_id)?.name ?? i.ingredient_id}: {i.previous_qty} → {i.counted_qty} (diferença {i.difference})</p>)}
    </div>
  </div>;
}

type ReplenishmentPlan = {
  target_multiplier: number; total: number; estimated_known_cost: number; items_without_cost: number; review_required: number;
  items: { ingredient_id: string; name: string; unit: Unit; stock: number; min_stock: number; target_stock: number | null;
    suggested: number | null; estimated_cost: number | null; review_required: boolean; reason: string }[];
};

type InventoryForecast = {
  window_days: number; lead_days: number; buffer_days: number; history_truncated: boolean; insufficient_history_count: number;
  items: { ingredient_id: string; name: string; unit: Unit; stock: number; sales_consumption: number; loss_qty: number;
    sales_days: number; daily_average: number; coverage_days: number | null; suggested: number | null;
    insufficient_history: boolean; review_negative_stock: boolean }[];
};

function ConsumptionForecastPanel() {
  const [open, setOpen] = useState(false);
  const [windowDays, setWindowDays] = useState("28");
  const [leadDays, setLeadDays] = useState("7");
  const [bufferDays, setBufferDays] = useState("2");
  const valid = [[windowDays, 7, 90], [leadDays, 1, 60], [bufferDays, 0, 30]].every(([value, min, max]) => String(value).trim() !== "" && Number.isInteger(Number(value)) && Number(value) >= Number(min) && Number(value) <= Number(max));
  const forecast = useQuery({ queryKey: ["inventory-forecast", windowDays, leadDays, bufferDays],
    queryFn: () => apiGet<InventoryForecast>(`/inventory/forecast?window_days=${windowDays}&lead_days=${leadDays}&buffer_days=${bufferDays}`), enabled: open && valid, staleTime: 60_000 });
  return <details className="mb-4 rounded-2xl border border-white/10 bg-panel p-4" onToggle={(e) => setOpen(e.currentTarget.open)} data-testid="consumption-forecast">
    <summary className="cursor-pointer font-semibold">Previsão por consumo · planejamento opcional</summary>
    <p className="mt-3 text-xs text-zinc-400">Média de saídas por venda dividida pela janela informada; dias sem movimentos contam como zero. Perdas aparecem separadas e estornos não reduzem esta média bruta. Prazo e margem são parâmetros desta consulta, sem alteração no cadastro do fornecedor. Nenhuma compra é registrada.</p>
    <div className="my-3 grid gap-3 sm:grid-cols-3">
      <div><Label htmlFor="forecast-window">Histórico (7 a 90 dias)</Label><Input id="forecast-window" type="number" min="7" max="90" step="1" value={windowDays} onChange={(e) => setWindowDays(e.target.value)} /></div>
      <div><Label htmlFor="forecast-lead">Prazo informado de entrega (1 a 60 dias)</Label><Input id="forecast-lead" type="number" min="1" max="60" step="1" value={leadDays} onChange={(e) => setLeadDays(e.target.value)} /></div>
      <div><Label htmlFor="forecast-buffer">Margem de segurança (0 a 30 dias)</Label><Input id="forecast-buffer" type="number" min="0" max="30" step="1" value={bufferDays} onChange={(e) => setBufferDays(e.target.value)} /></div>
    </div>
    {!valid && <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">Informe dias inteiros dentro dos intervalos indicados.</p>}
    {valid && forecast.isFetching && <p className="text-sm text-zinc-400">Calculando previsão…</p>}
    {valid && forecast.isError && <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">Não foi possível consultar o histórico. Confira a conexão.</p>}
    {valid && forecast.data && <div className="space-y-3">
      <p className="text-xs text-zinc-400">Meta: maior valor entre estoque mínimo e consumo previsto para prazo + margem. Unidades inteiras são arredondadas para cima. Exige vendas registradas em pelo menos 3 dias distintos; histórico incompleto não gera quantidade sugerida.</p>
      {forecast.data.history_truncated && <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">A janela excedeu 50 mil movimentos. Reduza o período para calcular sugestões completas.</p>}
      {forecast.data.items.length === 0 && <p className="text-sm text-zinc-400">Nenhum insumo disponível para previsão.</p>}
      {forecast.data.items.map((i) => <div key={i.ingredient_id} className="rounded-lg border border-white/10 p-3 text-sm">
        <div className="flex flex-wrap justify-between gap-2"><strong>{i.name}</strong><span>{i.insufficient_history ? "Histórico insuficiente para sugestão" : `Planejar ${i.suggested} ${i.unit}`}</span></div>
        <p className="mt-1 text-xs text-zinc-400">Vendas: {i.sales_consumption} {i.unit} em {i.sales_days} dia(s) com registro · média {i.daily_average} {i.unit}/dia · perdas separadas: {i.loss_qty} {i.unit} · cobertura estimada: {i.coverage_days === null ? "indisponível" : `${i.coverage_days} dias`}</p>
        {i.review_negative_stock && <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">Confira o saldo negativo antes de decidir a reposição.</p>}
      </div>)}
    </div>}
  </details>;
}

interface InventoryReview {
  legacy_lots: { review_id: string; purchase_id: string; ingredient_id: string; lot_number?: string; qty: number; restored_qty?: number; created_at: string }[];
  table_batches?: { id: string; number: number; table_label?: string; batch_id: string; stage?: string; operator_name?: string; created_at?: string; item_ids?: string[] }[];
  pending_sales: { id: string; number: number; paid_at?: string; channel: string }[];
  lot_excess: { ingredient_id: string; name?: string; tracked: number; stock: number; difference: number }[];
  truncated: boolean;
}

type ReviewPreview = {
  token: string;
  order_number: number;
  matches?: boolean;
  expected?: Record<string, number>;
  observed?: Record<string, number>;
  qty?: number;
  restored_qty?: number;
  items?: { name: string; qty: number }[];
};

function ReconciliationForm({ path, historical }: { path: string; historical?: boolean }) {
  const [number, setNumber] = useState("");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [preview, setPreview] = useState<ReviewPreview>();
  const query = historical ? `?order_number=${encodeURIComponent(number)}` : "";
  const review = useMutation({
    mutationFn: () => apiGet<ReviewPreview>(path + query),
    onSuccess: setPreview,
    onError: (error) => toast.error(errMsg(error)),
  });
  const approve = useMutation({
    mutationFn: (token: string) => apiPost(`${path}/approve${query}`, { token, reason: reason.trim(), confirmed }),
    onSuccess: () => {
      toast.success("Aprovação registrada na auditoria.");
      void queryClient.invalidateQueries({ queryKey: ["inventory-reconciliation"] });
      setPreview(undefined);
    },
    onError: (error) => {
      setPreview(undefined);
      setConfirmed(false);
      toast.error(errMsg(error));
    },
  });
  return <div className="my-2 flex max-w-xl flex-col items-start gap-2 rounded-lg border border-white/10 p-3">
    {historical && <label className="space-y-1">Número do pedido
      <Input type="number" min={1} value={number} disabled={review.isPending || approve.isPending}
        onChange={(event) => { setNumber(event.target.value); setPreview(undefined); setConfirmed(false); }} />
    </label>}
    <Button type="button" variant="outline" size="sm" disabled={review.isPending || approve.isPending || Boolean(historical && !number)}
      onClick={() => { setPreview(undefined); setConfirmed(false); review.mutate(); }}>Gerar prévia</Button>
    {preview && <>
      <p>Pedido #{preview.order_number}</p>
      {preview.items && <ul>{preview.items.map((item, index) => <li key={index}>{item.qty} × {item.name}</li>)}</ul>}
      {historical ? <p>Baixa {preview.qty} · devolvido {preview.restored_qty}. A aprovação registra o vínculo histórico.</p>
        : <>
          <p>{preview.matches ? "As quantidades registradas coincidem com a ficha técnica da venda." : "As quantidades divergem ou a ficha técnica está incompleta."}</p>
          <ul>{Object.keys({ ...preview.expected, ...preview.observed }).map((id) => <li key={id}>
            {id} · previsto {preview.expected?.[id] ?? 0} · registrado {preview.observed?.[id] ?? 0}
          </li>)}</ul>
        </>}
      {preview.matches !== false && <>
        <label className="w-full space-y-1">Justificativa
          <Input maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
        </label>
        <label className="flex items-start gap-2">
          <Checkbox checked={confirmed} onCheckedChange={(value) => setConfirmed(value === true)} />
          {historical ? "Conferi o lote e o pedido indicado." : "Conferi o pagamento quando aplicável, o estoque físico e os registros de cozinha, fiado e documento fiscal aplicáveis."}
        </label>
        <Button type="button" size="sm" disabled={!confirmed || reason.trim().length < 10 || approve.isPending}
          onClick={() => approve.mutate(preview.token)}>Aprovar reconciliação</Button>
      </>}
    </>}
  </div>;
}

function InventoryReports({ isAdmin }: { isAdmin: boolean }) {
  const [days, setDays] = useState(30);
  const movement = useQuery({
    queryKey: ["inventory-movement-report", days],
    queryFn: () => apiGet<{ movements: { ingredient_id: string; name: string; type: StockMove["type"]; quantity: number; count: number; recorded_cost: number }[];
      purchases: { count: number; cost: number }; truncated: boolean }>(`/inventory/movement-report?days=${days}`),
  });
  const review = useQuery({
    queryKey: ["inventory-reconciliation"],
    queryFn: () => apiGet<InventoryReview>("/inventory/reconciliation"), enabled: isAdmin,
  });
  return <div className="space-y-4">
    <div className="space-y-3 rounded-xl border border-white/10 bg-panel p-4">
      <label className="flex flex-wrap items-center gap-2 text-sm">Período
        <select value={days} onChange={(event) => setDays(Number(event.target.value))} className="rounded border border-white/15 bg-background p-2">
          {[7, 30, 90].map((period) => <option key={period} value={period}>{period} dias</option>)}
        </select>
      </label>
      {movement.isPending && <p role="status">Carregando movimentações…</p>}
      {movement.isError && <p role="alert">Não foi possível carregar o relatório de movimentações.</p>}
      {movement.data && <>
        <p className="text-sm">{movement.data.purchases.count} compra(s) · {brl(movement.data.purchases.cost)}</p>
        {movement.data.truncated && <p className="text-xs text-amber-800 dark:text-amber-300">Exibindo até mil combinações de item e tipo. Reduza o período para detalhar.</p>}
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Item</TableHead><TableHead>Tipo</TableHead><TableHead>Quantidade</TableHead><TableHead>Registros</TableHead><TableHead>Custo registrado</TableHead></TableRow></TableHeader>
            <TableBody>{movement.data.movements.map((row) => <TableRow key={`${row.ingredient_id}:${row.type}`}>
              <TableCell>{row.name}</TableCell><TableCell>{MOVE_LABEL[row.type]}</TableCell><TableCell>{row.quantity.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}</TableCell>
              <TableCell>{row.count}</TableCell><TableCell>{row.recorded_cost ? brl(row.recorded_cost) : "—"}</TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </div>
      </>}
    </div>
    {isAdmin && <section className="space-y-3 rounded-xl border border-white/10 bg-panel p-4">
      <h3 className="font-semibold">Conferência de estoque</h3>
      {review.isPending && <p role="status">Consultando inconsistências…</p>}
      {review.isError && <p role="alert">Não foi possível carregar a conferência.</p>}
      {review.data && <>
        {review.data.truncated && <p className="text-xs text-amber-800 dark:text-amber-300">Amostra limitada a 100 registros por categoria.</p>}
        <details><summary>Envios interrompidos de mesas e comandas ({review.data.table_batches?.length ?? 0})</summary>
          <ul className="space-y-2 text-sm">{review.data.table_batches?.map((batch) => <li key={batch.batch_id} className="rounded-md border border-border p-2">
            <p>Pedido #{batch.number}{batch.table_label && ` · ${batch.table_label}`}{batch.operator_name && ` · ${batch.operator_name}`}{batch.created_at && ` · ${fmtDateTime(batch.created_at)}`}</p>
            <p>{batch.stage === "stock_recorded" ? "Baixa registrada. Repita o envio original para atualizar os totais." :
              batch.stage === "ticket_recorded" ? "Ticket registrado. Confira o estoque antes de prosseguir." :
              batch.stage === "items_recorded" ? "Itens registrados. Confira se o ticket chegou ao preparo." :
              "Envio anterior sem etapas registradas. Confira preparo e estoque."}</p>
            {batch.stage !== "stock_recorded" && <ReconciliationForm path={`/inventory/reconciliation/table-batches/${batch.id}/${batch.batch_id}`} />}
            {!!batch.item_ids?.length && <p className="break-all text-xs text-muted-foreground">Itens · {batch.item_ids.join(", ")}</p>}
          </li>)}</ul>
        </details>
        <details><summary>Pedidos com baixa pendente ({review.data.pending_sales.length})</summary>
          <ul className="space-y-1 text-sm">{review.data.pending_sales.map((sale) => <li key={sale.id}>Pedido #{sale.number} · {sale.channel === "delivery" ? "Delivery" : "Balcão"}{sale.paid_at && ` · ${fmtDateTime(sale.paid_at)}`}<ReconciliationForm path={`/inventory/reconciliation/sales/${sale.id}`} /></li>)}</ul>
        </details>
        <details><summary>Itens com saldo dos lotes acima do estoque ({review.data.lot_excess.length})</summary>
          <ul className="space-y-1 text-sm">{review.data.lot_excess.map((lot) => <li key={lot.ingredient_id}>{lot.name ?? lot.ingredient_id} · lotes {lot.tracked} · saldo {lot.stock}</li>)}</ul>
        </details>
        <details><summary>Baixas históricas sem referência de venda ({review.data.legacy_lots.length})</summary>
          <ul className="space-y-1 text-sm">{review.data.legacy_lots.map((lot) => <li key={lot.review_id}>{fmtDateTime(lot.created_at)} · lote {lot.lot_number || lot.purchase_id} · baixa {lot.qty} · devolvido {lot.restored_qty ?? 0}<ReconciliationForm historical path={`/inventory/reconciliation/lots/${lot.review_id}`} /></li>)}</ul>
        </details>
      </>}
    </section>}
  </div>;
}

export default function Estoque() {
  const { workspaceOnly, focusControl } = useWorkspaceFocus();
  const { data: me } = useMe();
  const [targetMultiplier, setTargetMultiplier] = useState("2");
  const replenishment = useQuery({ queryKey: ["inventory-replenishment", targetMultiplier], queryFn: () => apiGet<ReplenishmentPlan>(`/inventory/replenishment?target_multiplier=${targetMultiplier}`), refetchInterval: 15000 });
  const ings = useQuery({ queryKey: ["ingredients"], queryFn: () => apiGet<Ingredient[]>("/ingredients"), refetchInterval: 15000 });
  const alerts = useQuery({ queryKey: ["inventory-alerts"], queryFn: () => apiGet<{ total: number; out_of_stock: number; low_stock: number; overstock?: number; estimated_minimum_cost: number }>("/inventory/alerts"), refetchInterval: 15000 });
  const moves = useQuery({ queryKey: ["stock-moves"], queryFn: () => apiGet<StockMove[]>("/stock/moves") });
  const batches = useQuery({ queryKey: ["production-batches"], queryFn: () => apiGet<ProductionBatch[]>("/production/batches") });
  const products = useQuery({ queryKey: ["products"], queryFn: () => apiGet<Product[]>("/products") });
  const [ingredientSearch, setIngredientSearch] = useState("");
  const [editing, setEditing] = useState<Ingredient | "new" | null>(null);
  const [moving, setMoving] = useState<Ingredient | null>(null);
  const list = ings.data ?? [];
  const normalizedQuery = ingredientSearch.trim().normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
  const visibleIngredients = list.filter((ingredient) => ingredient.name.normalize("NFD").replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR").includes(normalizedQuery));
  const low = list.filter((i) => i.stock <= 0 || (i.min_stock > 0 && i.stock < i.min_stock)).sort((a, b) => a.stock / a.min_stock - b.stock / b.min_stock);
  const overstock = list.filter((item) => item.max_stock != null && item.stock > item.max_stock);
  const shopping = replenishment.data?.items ?? [];
  const shoppingText = shopping.map((i) => `${i.name}: ${i.suggested === null ? "definir estoque mínimo" : `planejar ${i.suggested.toFixed(4)} ${i.unit}`} (atual ${i.stock}, mínimo ${i.min_stock})${i.review_required ? " · conferir saldo/mínimo" : ""}`).join("\n");
  const [moveFilter, setMoveFilter] = useState<StockMove["type"] | "all">("all");
  const [moveIngredient, setMoveIngredient] = useState("");
  const visibleMoves = (moves.data ?? []).filter((move) =>
    (moveFilter === "all" || move.type === moveFilter) &&
    (!moveIngredient || move.ingredient_id === moveIngredient));
  const losses = (moves.data ?? []).filter((m) => m.type === "perda");
  const lossTotal = losses.reduce((sum, m) => sum + (m.cost_total ?? 0), 0);
  const value = list.reduce((s, i) => s + Math.max(0, i.stock) * i.cost_per_unit, 0);
  const isAdmin = me?.role === "admin";

  return (
    <AppShell workspaceOnly={workspaceOnly} roles={["caixa", "cozinha"]}>
      <PageHeader title="Estoque & Insumos" subtitle="Baixa automática por ficha técnica a cada venda (PDV, mesas, QR e delivery)"
        actions={<>{focusControl}{isAdmin && <Button onClick={() => setEditing("new")} data-testid="new-ingredient-button"><Plus className="size-4" /> Novo insumo</Button>}</>} />
      <div className="@container">
        <div className="grid min-w-0 items-start gap-3 @min-[64rem]:grid-cols-[minmax(0,1fr)_minmax(14rem,25%)]">
      <Tabs defaultValue="insumos" className="min-w-0 border border-border bg-panel p-3">
        <TabsList className="w-full flex-wrap justify-start gap-1 group-data-horizontal/tabs:h-auto"><TabsTrigger value="insumos" data-testid="tab-insumos">Insumos</TabsTrigger><TabsTrigger value="movs" data-testid="tab-movimentacoes">Movimentações</TabsTrigger><TabsTrigger value="producao" data-testid="tab-producao">Produção por lote</TabsTrigger><TabsTrigger value="compras" data-testid="tab-compras">Compras e validade</TabsTrigger><TabsTrigger value="inventario" data-testid="tab-inventario">Inventário</TabsTrigger>{me?.role !== "cozinha" && <TabsTrigger value="relatorios">Relatórios</TabsTrigger>}</TabsList>
        <TabsContent value="insumos" className="mt-2">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Input type="search" aria-label="Buscar insumo" placeholder="Buscar insumo" value={ingredientSearch}
              onChange={(event) => setIngredientSearch(event.target.value)} className="max-w-sm" />
            <p className="text-xs text-muted-foreground">{visibleIngredients.length} de {list.length} insumos</p>
          </div>
          {ings.isError && <p role="alert" className="mb-2 text-sm text-destructive">A consulta de insumos falhou. Os dados disponíveis podem estar desatualizados.</p>}
          <div className="rounded-2xl border border-white/5 bg-panel">
            <Table stacked>
              <TableHeader><TableRow><TableHead>Insumo</TableHead><TableHead className="text-right">Estoque</TableHead><TableHead className="text-right">Mínimo</TableHead><TableHead className="text-right">Custo/un</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {!visibleIngredients.length && <TableRow><TableCell colSpan={5} className="text-muted-foreground">{ings.isLoading ? "Consultando insumos…" : "Nenhum insumo para esta busca."}</TableCell></TableRow>}
                {visibleIngredients.map((i) => {
                  const isLow = i.min_stock > 0 && i.stock <= i.min_stock;
                  return (
                    <TableRow key={i.id} data-testid={`ingredient-row-${i.id}`}>
                      <TableCell label="Insumo" className="font-medium text-white">
                        <span className="flex min-w-0 items-center gap-2 wrap-anywhere">{isLow && <AlertTriangle className="size-4 text-red-400" />}{i.name}</span>
                        {i.unit === "kg" && !!i.units_per_kg && <span className="text-xs text-zinc-400">Produção estimada: {Math.floor(Math.max(0, i.stock * i.units_per_kg))} un. ({i.units_per_kg} por kg)</span>}
                      </TableCell>
                      <TableCell label="Estoque" className={cn("text-right font-mono", isLow ? "text-red-700 dark:text-red-300" : "text-foreground")} data-testid={`ingredient-stock-${i.id}`}>{i.stock.toFixed(2)} {i.unit}</TableCell>
                      <TableCell label="Mínimo" className="text-right font-mono text-zinc-500">{i.min_stock} {i.unit}</TableCell>
                      <TableCell label="Custo unitário" className="text-right font-mono text-zinc-400">{brl(i.cost_per_unit)}</TableCell>
                      <TableCell label="Ações" className="text-right">
                        <Button size="sm" variant="outline" onClick={() => setMoving(i)} data-testid={`move-ingredient-${i.id}`}><ArrowDownToLine className="size-3.5" /> Movimentar</Button>
                        {isAdmin && <Button size="sm" variant="ghost" onClick={() => setEditing(i)} data-testid={`edit-ingredient-${i.id}`}>Editar</Button>}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
        {me?.role !== "cozinha" && <TabsContent value="relatorios" className="mt-4"><InventoryReports isAdmin={isAdmin} /></TabsContent>}
        <TabsContent value="inventario" className="mt-4"><InventoryPanel ingredients={list} onSaved={inv} /></TabsContent>
        <TabsContent value="compras" className="mt-4"><PurchasePanel ingredients={list} products={products.data ?? []} onSaved={inv} /></TabsContent>
        <TabsContent value="producao" className="mt-4 space-y-4"><ProductionBatchForm ingredients={list} products={products.data ?? []} onSaved={() => { void batches.refetch(); void ings.refetch(); void products.refetch(); }} /><div className="rounded-2xl border border-white/5 bg-panel"><Table stacked><TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Insumo</TableHead><TableHead>Tipo</TableHead><TableHead>Kg</TableHead><TableHead>Unidades</TableHead><TableHead>Rendimento</TableHead><TableHead>Custo total</TableHead><TableHead>Custo/un.</TableHead></TableRow></TableHeader><TableBody>{(batches.data ?? []).map((b) => <TableRow key={b.id}><TableCell label="Data">{fmtDateTime(b.created_at)}</TableCell><TableCell label="Insumo">{b.ingredient_name}</TableCell><TableCell label="Tipo">{b.production_type === "porcao" ? "Porções" : "Espetinhos"}</TableCell><TableCell label="Kg">{b.kg}</TableCell><TableCell label="Unidades">{b.units}</TableCell><TableCell label="Rendimento">{b.units_per_kg.toFixed(2)}</TableCell><TableCell label="Custo total">{brl(b.total_cost)}</TableCell><TableCell label="Custo unitário">{brl(b.cost_per_unit)}</TableCell></TableRow>)}</TableBody></Table></div></TabsContent>
        <TabsContent value="movs" className="mt-4">
          <div className="mb-2 flex flex-wrap items-end gap-2">
            <label className="grid min-w-0 gap-1 text-sm">Insumo
              <select aria-label="Insumo da movimentação" className="max-w-full rounded border border-border bg-elevated p-2" value={moveIngredient} onChange={(event) => setMoveIngredient(event.target.value)}>
                <option value="">Todos</option>
                {list.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-sm">Tipo
              <select aria-label="Tipo da movimentação" className="max-w-full rounded border border-border bg-elevated p-2" value={moveFilter} onChange={(event) => setMoveFilter(event.target.value as typeof moveFilter)}>
                <option value="all">Todos</option>
                {Object.entries(MOVE_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <span className="text-sm text-muted-foreground" role="status">{visibleMoves.length} registros</span>
          </div>
          <div className="rounded-2xl border border-white/5 bg-panel">
            <Table stacked>
              <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Insumo</TableHead><TableHead>Tipo</TableHead><TableHead className="text-right">Qtd</TableHead><TableHead>Obs.</TableHead></TableRow></TableHeader>
              <TableBody>
                {!visibleMoves.length && <TableRow><TableCell colSpan={5}>Nenhuma movimentação para os filtros atuais.</TableCell></TableRow>}
                {visibleMoves.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell label="Data" className="text-xs text-zinc-400">{fmtDateTime(m.created_at)}</TableCell>
                    <TableCell label="Insumo" className="text-white">{m.ingredient_name}</TableCell>
                    <TableCell label="Tipo" className="text-foreground">{MOVE_LABEL[m.type]}</TableCell>
                    <TableCell label="Quantidade" className={cn("text-right font-mono", m.qty < 0 ? "text-red-700 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300")}>{m.qty > 0 ? "+" : ""}{m.qty}</TableCell>
                    <TableCell label="Observação" className="text-xs text-zinc-500">{m.reason && `${m.reason} · `}{m.note} {m.by_name && `· ${m.by_name}`}{m.type === "perda" && ` · ${brl(m.cost_total ?? 0)}`}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>
          <aside className="min-w-0" aria-label="Posição e planejamento de estoque">
            <h2 className="mb-2 text-base font-semibold">Posição e planejamento</h2>
      <div className="mb-2 grid gap-1">
        <Stat label="Insumos" value={String(list.length)} testid="stock-ingredient-count" />
        <Stat label="Valor em estoque" value={brl(value)} testid="stock-value" />
        <Stat label="Reposição urgente" value={String(low.length)} testid="stock-low-count" accent="text-red-700 dark:text-red-300" />
      </div>
      {alerts.data && alerts.data.total > 0 && <div className="mb-4 rounded-2xl border border-red-400/20 bg-red-400/5 p-3 text-sm wrap-anywhere" data-testid="inventory-alert-summary"><strong className="text-red-700 dark:text-red-200">Alertas de estoque:</strong> {alerts.data.out_of_stock} sem estoque · {alerts.data.low_stock} abaixo do mínimo · Custo estimado para atingir os mínimos: <strong>{brl(alerts.data.estimated_minimum_cost)}</strong></div>}
      {overstock.length > 0 && <details className="mb-4 rounded-xl border border-amber-400/25 bg-amber-400/5 p-3 text-sm">
        <summary>{overstock.length} item(ns) acima do estoque máximo</summary>
        <ul className="mt-2 space-y-1 wrap-anywhere">{overstock.map((item) => <li key={item.id}>{item.name} · saldo {item.stock} {item.unit} · máximo {item.max_stock} {item.unit}</li>)}</ul>
      </details>}
      {replenishment.isError && <p role="alert" className="mb-4 text-sm text-amber-800 dark:text-amber-300">Não foi possível carregar o planejamento de reposição. Confira a conexão e tente novamente.</p>}
      {shopping.length > 0 && <div className="mb-4 rounded-2xl border border-amber-400/30 bg-amber-400/5 p-4" data-testid="stock-shopping-list">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-200"><ClipboardList className="size-4" /> Planejamento de reposição ({shopping.length})</h3>
          <Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(shoppingText).then(() => toast.success("Lista copiada")).catch(() => toast.error("Não foi possível copiar a lista"))} data-testid="stock-copy-shopping">Copiar lista</Button>
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-2"><Label htmlFor="replenishment-target">Meta de reposição</Label><select id="replenishment-target" value={targetMultiplier} onChange={(e) => setTargetMultiplier(e.target.value)} className="rounded-md border border-white/20 bg-panel p-2" data-testid="replenishment-target"><option value="1">1 × estoque mínimo</option><option value="2">2 × estoque mínimo</option><option value="3">3 × estoque mínimo</option></select></div>
        <p className="mb-2 text-xs text-zinc-400">Consulta para planejamento: não registra compras nem altera estoque. Confira saldos negativos e defina mínimos antes de comprar. Custos usam o cadastro, sem cotação de fornecedor.</p>
        <p className="mb-2 text-sm">Custo conhecido estimado: <strong>{brl(replenishment.data?.estimated_known_cost ?? 0)}</strong>{!!replenishment.data?.items_without_cost && ` · ${replenishment.data.items_without_cost} item(ns) sem estimativa`}</p>
        <ul className="space-y-2 text-sm wrap-anywhere">{shopping.map((i) => <li key={i.ingredient_id} className="flex flex-wrap justify-between gap-2"><span className="min-w-0">{i.name}{i.review_required && <span className="block text-xs text-amber-800 dark:text-amber-200">{i.reason === "configure_minimum" ? "Defina o estoque mínimo" : "Confira o saldo negativo"}</span>}</span><span className="min-w-0 font-mono text-amber-800 dark:text-amber-200">{i.suggested === null ? "Quantidade a definir" : `${i.suggested} ${i.unit}`}{i.estimated_cost !== null && ` · ${brl(i.estimated_cost)}`}</span></li>)}</ul>
      </div>}
      <ConsumptionForecastPanel />
      <div className="mb-4 rounded-2xl border border-white/5 bg-panel p-4"><p className="text-xs text-zinc-400">Prejuízo por perdas (últimas 300 movimentações)</p><p className="font-mono text-xl text-red-700 dark:text-red-300">{brl(lossTotal)}</p><p className="text-xs text-zinc-500">{losses.length} ocorrências</p></div>
          </aside>
        </div>
      </div>
      <IngredientDialog editing={editing} onClose={() => setEditing(null)} />
      <MoveDialog ing={moving} onClose={() => setMoving(null)} />
    </AppShell>
  );
}

function IngredientDialog({ editing, onClose }: { editing: Ingredient | "new" | null; onClose: () => void }) {
  return (
    <Dialog open={!!editing} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto border-white/10 bg-elevated" data-testid="ingredient-dialog">
        {editing && <IngredientForm key={editing === "new" ? "n" : editing.id} editing={editing} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function IngredientForm({ editing, onClose }: { editing: Ingredient | "new"; onClose: () => void }) {
  const init = editing === "new" ? { name: "", unit: "kg" as Unit, stock: "0", min_stock: "0", cost_per_unit: "0", units_per_kg: "0" }
    : { name: editing.name, unit: editing.unit, stock: String(editing.stock), min_stock: String(editing.min_stock), cost_per_unit: String(editing.cost_per_unit), units_per_kg: String(editing.units_per_kg ?? 0) };
  const [f, setF] = useState(init);
  const [maximum, setMaximum] = useState(editing === "new" || editing.max_stock == null ? "" : String(editing.max_stock));
  const [blockNegative, setBlockNegative] = useState(editing === "new" || editing.block_negative_stock !== false);
  const maxStock = maximum.trim() ? catalogNumber(maximum) : null;
  const numbers = ingredientValues(f, f.unit);
  const invalidMaximum = !!maximum.trim() && (maxStock === null || maxStock < (numbers?.min_stock ?? 0));
  const save = useMutation({
    mutationFn: (b: IngredientIn) => editing === "new" ? apiPost<Ingredient>("/ingredients", b) : apiPut<Ingredient>(`/ingredients/${editing.id}`, { ...b, expected_stock: editing.stock }),
    onSuccess: () => { toast.success("Insumo salvo"); inv(); void queryClient.invalidateQueries({ queryKey: ["products"] }); onClose(); },
  });
  return (
    <form className="grid min-w-0 gap-4" onSubmit={(event) => {
      event.preventDefault();
      if (f.name.trim() && numbers && !invalidMaximum && !save.isPending) {
        save.mutate({ name: f.name.trim(), unit: f.unit, ...numbers, max_stock: maxStock, block_negative_stock: blockNegative });
      }
    }}>
      <DialogHeader><DialogTitle className="font-heading text-white">{editing === "new" ? "Novo insumo" : "Editar insumo"}</DialogTitle></DialogHeader>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Label htmlFor="ingredient-name" className="text-xs text-zinc-400">Nome</Label><Input id="ingredient-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="mt-1" data-testid="ingredient-name-input" /></div>
        <div>
          <Label htmlFor="ingredient-unit" className="text-xs text-zinc-400">Unidade</Label>
          <Select value={f.unit} onValueChange={(v: string) => setF({ ...f, unit: v as Unit })}>
            <SelectTrigger id="ingredient-unit" className="mt-1 w-full" data-testid="ingredient-unit-select"><SelectValue /></SelectTrigger>
            <SelectContent>{UNITS.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div><Label htmlFor="ingredient-cost" className="text-xs text-zinc-400">Custo por unidade (R$)</Label><Input id="ingredient-cost" inputMode="decimal" value={f.cost_per_unit} onChange={(e) => setF({ ...f, cost_per_unit: e.target.value })} className="mt-1 font-mono" data-testid="ingredient-cost-input" /></div>
        <div><Label htmlFor="ingredient-stock" className="text-xs text-zinc-400">Estoque atual</Label><Input id="ingredient-stock" inputMode="decimal" value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value })} className="mt-1 font-mono" data-testid="ingredient-stock-input" /></div>
        {f.unit === "kg" && <div className="sm:col-span-2"><Label htmlFor="ingredient-yield" className="text-xs text-zinc-400">Produção: quantas unidades rende 1 kg?</Label><Input id="ingredient-yield" value={f.units_per_kg} onChange={(e) => setF({ ...f, units_per_kg: e.target.value })} placeholder="Ex.: 10 espetinhos por kg" inputMode="decimal" className="mt-1 font-mono" data-testid="ingredient-yield-input" /><p className="mt-1 text-xs text-zinc-500">Estimativa: {numbers ? Math.floor(Math.max(0, numbers.stock * numbers.units_per_kg)) : "—"} unidades com o estoque atual. Não altera a baixa em kg da ficha técnica.</p></div>}
        <div><Label htmlFor="ingredient-min" className="text-xs text-zinc-400">Estoque mínimo</Label><Input id="ingredient-min" inputMode="decimal" value={f.min_stock} onChange={(e) => setF({ ...f, min_stock: e.target.value })} className="mt-1 font-mono" data-testid="ingredient-min-input" /></div>
      </div>
      <div><Label htmlFor="ingredient-max" className="text-xs text-zinc-400">Estoque máximo (opcional)</Label><Input id="ingredient-max" inputMode="decimal" value={maximum} onChange={(event) => setMaximum(event.target.value)} /></div>
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={blockNegative} onCheckedChange={(checked) => setBlockNegative(!!checked)} /> Bloquear saída e venda com saldo insuficiente</label>
      {invalidMaximum && <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">O estoque máximo deve ser igual ou maior que o mínimo.</p>}
      {!f.name.trim() && <p className="text-sm text-zinc-400">Informe o nome do insumo.</p>}
      {!numbers && <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">Preencha os valores numéricos. Use vírgula ou ponto para decimais; custo, mínimo e rendimento devem ser zero ou positivos.</p>}
      {save.isError && <p role="alert" className="text-sm text-destructive">{errMsg(save.error)}</p>}
      <Button type="submit" className="h-11" disabled={!f.name.trim() || !numbers || invalidMaximum || save.isPending} data-testid="ingredient-save-button">{save.isPending ? "Salvando…" : "Salvar insumo"}</Button>
    </form>
  );
}

function MoveDialog({ ing, onClose }: { ing: Ingredient | null; onClose: () => void }) {
  const [type, setType] = useState<"entrada" | "saida" | "ajuste" | "perda">("entrada");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState("desperdicio");
  const [note, setNote] = useState("");
  const parsedQty = catalogNumber(qty);
  const validQty = parsedQty !== null && (type === "ajuste" ? parsedQty >= 0 : parsedQty > 0) && (ing?.unit !== "un" || Number.isInteger(parsedQty));
  const save = useMutation({
    mutationFn: () => apiPost<Ingredient>("/stock/moves", { ingredient_id: ing!.id, type, qty: parsedQty, note, ...(type === "perda" ? { reason } : {}) }),
    onSuccess: (i) => { toast.success(`${i.name}: ${i.stock.toFixed(2)} ${i.unit}`); inv(); setQty(""); setNote(""); onClose(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <Dialog open={!!ing} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="border-white/10 bg-elevated" data-testid="stock-move-dialog">
        <DialogHeader><DialogTitle className="font-heading text-white">Movimentar · {ing?.name}</DialogTitle></DialogHeader>
        <p className="text-sm text-zinc-400">Atual: <span className="font-mono text-white">{ing?.stock.toFixed(2)} {ing?.unit}</span></p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(["entrada", "saida", "ajuste", "perda"] as const).map((t) => (
            <Button key={t} variant={type === t ? "default" : "outline"} onClick={() => setType(t)} data-testid={`stock-move-type-${t}`}>{MOVE_LABEL[t].split("/")[0]}</Button>
          ))}
        </div>
        {type === "perda" && <div><Label>Motivo da perda</Label><Select value={reason} onValueChange={setReason}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="vencimento">Vencimento</SelectItem><SelectItem value="quebra">Quebra</SelectItem><SelectItem value="desperdicio">Desperdício</SelectItem><SelectItem value="outro">Outro</SelectItem></SelectContent></Select><p className="mt-2 text-xs text-red-700 dark:text-red-300">Prejuízo estimado: {brl(Math.max(0, parsedQty ?? 0) * (ing?.cost_per_unit ?? 0))}</p></div>}
        <Input placeholder={type === "ajuste" ? "Novo saldo contado" : "Quantidade"} value={qty} inputMode="decimal" onChange={(e) => setQty(e.target.value)} className="font-mono" data-testid="stock-move-qty-input" />
        <Input placeholder="Observação (NF fornecedor, perda…)" value={note} onChange={(e) => setNote(e.target.value)} data-testid="stock-move-note-input" />
        {!!qty && !validQty && <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">Informe uma quantidade válida. Entradas e saídas devem ser maiores que zero; ajustes podem ser zero. Itens por unidade exigem números inteiros.</p>}
        <Button disabled={!validQty || save.isPending} onClick={() => save.mutate()} data-testid="stock-move-save-button">Confirmar</Button>
      </DialogContent>
    </Dialog>
  );
}
