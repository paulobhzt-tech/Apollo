import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Box, CircleHelp, Copy, Download, ImagePlus, Pencil, Plus, Printer as PrinterIcon, Search, Tags, Trash2, Utensils } from "lucide-react";
import { fileToDataUrl } from "@/lib/image";
import { toast } from "sonner";
import { catalogNumber, formatCurrencyTyping } from "@/lib/catalog-form";
import AppShell, { PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { brl, errMsg } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import type { BulkDeleteIn, OkOut, Category, CategoryIn, Environment, EnvironmentIn, Ingredient, OptionGroup, Product, ProductChannel, ProductIn, RecipeItem, Station } from "@/lib/types";
import { cn } from "@/lib/utils";
import { envName, useEnvironments } from "@/lib/environments";

const inv = () => { void queryClient.invalidateQueries({ queryKey: ["products"] }); void queryClient.invalidateQueries({ queryKey: ["categories"] }); };

export default function Produtos() {
  const products = useQuery({ queryKey: ["products"], queryFn: () => apiGet<Product[]>("/products") });
  const categories = useQuery({ queryKey: ["categories"], queryFn: () => apiGet<Category[]>("/categories") });
  const ingredients = useQuery({ queryKey: ["ingredients"], queryFn: () => apiGet<Ingredient[]>("/ingredients") });
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [copySource, setCopySource] = useState<Product | null>(null);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"name" | "price" | "cost" | "code">("name");
  const [activeOnly, setActiveOnly] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("");
  const envs = useEnvironments();
  const cats = categories.data ?? [];
  const catName = (id: string) => cats.find((c) => c.id === id)?.name ?? "—";
  const del = useMutation({
    mutationFn: (id: string) => apiDelete(`/products/${id}`),
    onSuccess: () => { toast.success("Produto apagado"); inv(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const [sel, setSel] = useState<string[]>([]);
  const all = products.data ?? [];
  const visible = all.filter(p => (!activeOnly || p.active) && (!categoryFilter || p.category_id === categoryFilter) && [p.name, p.code, p.barcode ?? "", p.description, catName(p.category_id)].some(v => v.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")))).sort((a, b) => sortBy === "name" ? a.name.localeCompare(b.name, "pt-BR") : sortBy === "code" ? a.code.localeCompare(b.code, "pt-BR", { numeric: true }) : a[sortBy] - b[sortBy]);
  const exportProducts = () => {
    const quote = (v: string | number) => '"' + String(v).replaceAll('"', '""') + '"';
    const rows = [["Código", "Categoria", "Produto", "Custo", "Venda", "Ativo"], ...visible.map(p => [p.code, catName(p.category_id), p.name, p.cost.toFixed(2), p.price.toFixed(2), p.active ? "Sim" : "Não"])];
    const blob = new Blob(["\uFEFF", rows.map(row => row.map(quote).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "produtos-apollo.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success("Lista exportada em CSV compatível com Excel");
  };
  const bulk = useMutation({
    mutationFn: (ids: string[]) => apiPost<OkOut>("/products/bulk-delete", { ids } satisfies BulkDeleteIn),
    onSuccess: (r) => { toast.success(r.message); setSel([]); inv(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <AppShell roles={[]}>
      <PageHeader title="Cadastro de Produtos" subtitle="Cadastrar e editar produtos com foto, categorias, ambientes de produção, combos e ficha técnica"
        actions={<Button onClick={() => setEditing("new")} data-testid="new-product-button"><Plus className="size-4" /> Novo produto</Button>} />
      <Tabs defaultValue="produtos">
        <TabsList>
          <TabsTrigger value="produtos" data-testid="tab-produtos">Produtos</TabsTrigger>
          <TabsTrigger value="categorias" data-testid="tab-categorias">Categorias</TabsTrigger>
          <TabsTrigger value="ambientes" data-testid="tab-ambientes">Ambientes</TabsTrigger>
        </TabsList>
        <TabsContent value="produtos" className="mt-2">
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded border border-border bg-panel p-2" data-testid="products-toolbar">
            <div className="relative min-w-0 grow basis-48"><Search className="absolute left-3 top-2.5 size-4 text-zinc-400" /><Input className="pl-9" placeholder="Pesquisar nome, código ou categoria..." value={search} onChange={e => setSearch(e.target.value)} data-testid="products-search" /></div>
            <select aria-label="Filtrar por categoria" className="h-9 max-w-full rounded-md border border-border bg-background px-2 text-sm" value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}>
              <option value="">Todas as categorias</option>
              {cats.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
            <select aria-label="Ordenar produtos" className="h-9 rounded-md border border-white/15 bg-background px-3 text-sm" value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}>
              <option value="name">Nome</option><option value="code">Código</option><option value="price">Preço de venda</option><option value="cost">Preço de custo</option>
            </select>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={activeOnly} onCheckedChange={v => setActiveOnly(!!v)} /> Somente ativos</label>
            <Button variant="outline" onClick={() => window.print()}><PrinterIcon className="size-4" /> Imprimir</Button>
            <Button variant="outline" onClick={exportProducts} data-testid="products-export-csv"><Download className="size-4" /> Exportar Excel (CSV)</Button>
          </div>
          <div className="mb-2 text-sm text-foreground">Produtos ({visible.length}) · Ativos ({visible.filter(p => p.active).length})</div>
          {sel.length > 0 && (
            <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-2 animate-rise" data-testid="product-bulk-bar">
              <span className="text-sm text-red-700 dark:text-red-200">{sel.length} produto(s) selecionado(s) · {visible.filter(product => sel.includes(product.id)).length} visível(is)</span>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setSel([])}>Limpar seleção</Button>
                <Button size="sm" variant="destructive" disabled={bulk.isPending} onClick={() => window.confirm(`Apagar ${sel.length} produto(s)? As vendas antigas continuam no histórico.`) && bulk.mutate(sel)} data-testid="product-bulk-delete-button">
                  <Trash2 className="size-4" /> Apagar selecionados
                </Button>
              </div>
            </div>
          )}
          <div className="rounded border border-border bg-panel">
            <Table stacked aria-label="Cadastro de produtos">
              <TableHeader>
                <TableRow><TableHead className="w-8"><Checkbox checked={all.length > 0 && sel.length === all.length} onCheckedChange={(v) => setSel(v ? all.map((p) => p.id) : [])} data-testid="product-select-all" /></TableHead><TableHead>Cód. PDV</TableHead><TableHead>Produto</TableHead><TableHead>Categoria</TableHead><TableHead>Ambiente</TableHead><TableHead className="text-right">Preço</TableHead><TableHead className="text-right">Custo</TableHead><TableHead className="text-right">Margem</TableHead><TableHead>Status venda</TableHead><TableHead /></TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((p) => (
                  <TableRow key={p.id} data-state={sel.includes(p.id) ? "selected" : undefined} data-testid={`product-row-${p.code || p.id}`}>
                    <TableCell label="Selecionar"><Checkbox aria-label={`Selecionar ${p.name}`} checked={sel.includes(p.id)} onCheckedChange={() => toggle(p.id)} data-testid={`product-select-${p.code || p.id}`} /></TableCell>
                    <TableCell label="Cód. PDV" className="font-mono text-xs text-zinc-400">{p.code || "—"}</TableCell>
                    <TableCell label="Produto" className="whitespace-normal wrap-anywhere">
                      <div className="flex items-center gap-3">
                        {p.image ? <img src={p.image} alt="" className="size-7 shrink-0 rounded object-cover" /> : null}
                        <div>
                          <p className="font-medium text-foreground">{p.name} {!p.active && <Badge variant="outline">Inativo</Badge>}</p>
                          <p className="font-mono text-xs text-zinc-500">{p.recipe.length} insumo(s)</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell label="Categoria" className="whitespace-normal text-foreground">{catName(p.category_id)}</TableCell>
                    <TableCell label="Ambiente" className="whitespace-normal text-foreground" data-testid={`product-env-${p.code || p.id}`}>
                      {envName(envs.data, p.station || cats.find((c) => c.id === p.category_id)?.station || "cozinha")}
                      {p.print_ticket === false ? <Badge variant="outline" className="ml-1">não imprime</Badge> : <PrinterIcon className="ml-1 inline size-3 text-zinc-500" />}
                    </TableCell>
                    <TableCell label="Preço" className="text-right font-mono">{brl(p.price)}</TableCell>
                    <TableCell label="Custo" className="text-right font-mono text-muted-foreground">{brl(p.cost)}{p.cost_price > 0 && <span className="ml-1 text-[10px] text-zinc-500">manual</span>}</TableCell>
                    <TableCell label="Margem" className={cn("text-right font-mono", p.margin_pct >= 65 ? "text-emerald-700 dark:text-emerald-300" : p.margin_pct >= 45 ? "text-amber-800 dark:text-amber-300" : "text-red-700 dark:text-red-300")}>{p.margin_pct}%</TableCell>
                    <TableCell label="Status"><span className={p.active ? "text-emerald-700 dark:text-emerald-300" : "text-muted-foreground"}>{p.active ? "● Ativo" : "○ Inativo"}</span></TableCell>
                    <TableCell label="Ações" className="text-right">
                      <Button size="icon-sm" variant="ghost" aria-label={`Duplicar ${p.name}`} title="Duplicar produto" onClick={() => { setCopySource(p); setEditing("new"); }}><Copy /></Button>
                      <Button size="icon-sm" variant="ghost" aria-label={`Editar ${p.name}`} onClick={() => setEditing(p)} data-testid={`edit-product-${p.code || p.id}`}><Pencil /></Button>
                      <Button size="icon-sm" variant="ghost" onClick={() => window.confirm(`Apagar ${p.name}?`) && del.mutate(p.id)} data-testid={`delete-product-${p.code || p.id}`}><Trash2 /></Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
        <TabsContent value="categorias" className="mt-4"><Categorias cats={cats} /></TabsContent>
        <TabsContent value="ambientes" className="mt-4"><Ambientes /></TabsContent>
      </Tabs>
      <div className="mt-3 flex flex-wrap justify-between gap-3 border-t border-white/10 py-3 text-xs text-zinc-400">
        <span>Total de itens: {visible.length}</span>
        <span>Custo médio: {brl(visible.length ? visible.reduce((s, p) => s + p.cost, 0) / visible.length : 0)}</span>
        <span>Venda média: {brl(visible.length ? visible.reduce((s, p) => s + p.price, 0) / visible.length : 0)}</span>
      </div>
      <ProductDialog editing={editing} copySource={copySource} onClose={() => { setEditing(null); setCopySource(null); }} cats={cats} ings={ingredients.data ?? []} products={all} />
    </AppShell>
  );
}

function Categorias({ cats }: { cats: Category[] }) {
  const [name, setName] = useState("");
  const [selectedStation, setStation] = useState<Station>("");
  const envs = useEnvironments();
  const stations = envs.data ?? [];
  const station = stations.some((entry) => entry.key === selectedStation) ? selectedStation
    : (stations.find((entry) => entry.key === "cozinha") ?? stations[0])?.key ?? "";
  const create = useMutation({
    mutationFn: (b: CategoryIn) => apiPost<Category>("/categories", b),
    onSuccess: () => { toast.success("Categoria criada"); setName(""); inv(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const del = useMutation({ mutationFn: (id: string) => apiDelete(`/categories/${id}`), onSuccess: inv, onError: (e) => toast.error(errMsg(e)) });
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(15rem,20rem)]">
      <div className="grid min-w-0 content-start gap-2 sm:grid-cols-2">
        {cats.map((c) => (
          <div key={c.id} className="flex items-center justify-between rounded-xl border border-white/5 bg-panel px-4 py-3" data-testid={`category-row-${c.id}`}>
            <div className="min-w-0"><p className="break-words font-medium text-white">{c.name}</p><p className="text-xs text-zinc-500">{envName(envs.data, c.station)}</p></div>
            <Button size="icon-sm" variant="ghost" onClick={() => del.mutate(c.id)} data-testid={`delete-category-${c.id}`}><Trash2 /></Button>
          </div>
        ))}
      </div>
      <form className="order-first h-fit min-w-0 space-y-3 lg:order-last rounded-2xl border border-border bg-panel p-4" onSubmit={(event) => {
        event.preventDefault();
        if (name.trim() && station && !create.isPending) create.mutate({ name: name.trim(), station, sort: cats.length });
      }}>
        <p className="text-sm font-medium text-foreground">Nova categoria</p>
        <Label htmlFor="category-name">Nome</Label>
        <Input id="category-name" placeholder="Nome da categoria" value={name} onChange={(e) => setName(e.target.value)} data-testid="category-name-input" />
        <Select value={station} disabled={!stations.length} onValueChange={(v: string) => setStation(v as Station)}>
          <SelectTrigger className="w-full" data-testid="category-station-select"><SelectValue>{(v) => envName(envs.data, v as string)}</SelectValue></SelectTrigger>
          <SelectContent>{stations.map((e) => <SelectItem key={e.key} value={e.key}>{e.name}</SelectItem>)}</SelectContent>
        </Select>
        {envs.isError && <p role="alert" className="text-sm">Não foi possível carregar os setores. <Button type="button" variant="outline" size="xs" onClick={() => void envs.refetch()}>Tentar novamente</Button></p>}
        {envs.isSuccess && !stations.length && <p role="status" className="text-sm">Cadastre um setor na aba Ambientes antes de criar a categoria.</p>}
        <Button type="submit" className="h-11 w-full" disabled={!name.trim() || !station || create.isPending} data-testid="category-save-button">{create.isPending ? "Salvando…" : "Salvar categoria"}</Button>
      </form>
    </div>
  );
}

const EMPTY: ProductIn = { name: "", description: "", category_id: "", price: 0, code: "", image: "", active: true, recipe: [], cost_price: 0, options: [], station: "", print_ticket: true };

function ProductDialog({ editing, copySource, onClose, cats, ings, products }: { editing: Product | "new" | null; copySource: Product | null; onClose: () => void; cats: Category[]; ings: Ingredient[]; products: Product[] }) {
  return (
    <Dialog open={!!editing} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="grid max-h-[94dvh] min-w-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-2 overflow-hidden border-border bg-elevated p-3 sm:max-w-5xl" data-testid="product-dialog">
        {editing && <ProductForm key={editing === "new" ? "new" : editing.id} editing={editing} copySource={copySource} onClose={onClose} cats={cats} ings={ings} products={products} />}
      </DialogContent>
    </Dialog>
  );
}

const CHANNELS: { id: ProductChannel; label: string }[] = [
  { id: "caixa", label: "Caixa" },
  { id: "comanda", label: "Comanda mobile" },
  { id: "qr", label: "Cardápio QR Code" },
  { id: "delivery", label: "Delivery" },
];

function ProductForm({ editing, copySource, onClose, cats, ings, products }: { editing: Product | "new"; copySource: Product | null; onClose: () => void; cats: Category[]; ings: Ingredient[]; products: Product[] }) {
  const source = editing === "new" ? copySource : editing;
  const [f, setF] = useState<ProductIn>(() => {
    if (!source) return { ...EMPTY, category_id: cats[0]?.id ?? "" };
    const { id: _id, cost: _cost, margin_pct: _margin, ...product } = source;
    return copySource ? { ...product, name: `${source.name} (cópia)`, code: "", barcode: "", active: false, stock_ingredient_id: null } : product;
  });
  const categoryId = f.category_id || (!source ? cats[0]?.id ?? "" : "");
  const channels = f.channels ?? CHANNELS.map(({ id }) => id);
  const invalidOptions = f.options.some((group) => !group.name.trim() || !group.choices.length ||
    group.choices.some((choice) => !choice.name.trim() || !Number.isFinite(choice.price) || choice.price < 0 ||
      (f.route_components && (!Number.isFinite(choice.component_qty ?? 1) || (choice.component_qty ?? 1) <= 0 || (choice.component_qty ?? 1) > 10000))));
  const componentProducts = products.filter((product) =>
    (editing === "new" || product.id !== editing.id) && !product.route_components);
  const missingComponents = f.route_components && !f.options.some((group) => group.choices.some((choice) => choice.product_id));
  const [uploading, setUploading] = useState(false);
  const envs = useEnvironments();
  const catStation = cats.find((c) => c.id === categoryId)?.station ?? "cozinha";
  const [priceStr, setPriceStr] = useState(source ? source.price.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "");
  const [costStr, setCostStr] = useState(source?.cost_price ? source.cost_price.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "");
  const [ingId, setIngId] = useState("");
  const [qty, setQty] = useState("");
  const recipeQuantity = catalogNumber(qty);
  const selectedIngredient = ings.find((ingredient) => ingredient.id === ingId);
  const validRecipeQuantity = recipeQuantity !== null && recipeQuantity > 0 &&
    (selectedIngredient?.unit !== "un" || Number.isInteger(recipeQuantity));
  const [targetMargin, setTargetMargin] = useState("60");
  const ingMap = Object.fromEntries(ings.map((i) => [i.id, i]));
  const recipeCost = f.stock_ingredient_id ? (ingMap[f.stock_ingredient_id]?.cost_per_unit ?? 0)
    : f.recipe.reduce((s, r) => s + (ingMap[r.ingredient_id]?.cost_per_unit ?? 0) * r.qty, 0);
  const parsedCost = costStr.trim() ? catalogNumber(costStr) : 0;
  const manualCost = parsedCost ?? 0;
  const cost = manualCost > 0 ? manualCost : recipeCost;
  const parsedPrice = catalogNumber(priceStr);
  const price = parsedPrice ?? 0;
  const categoryExists = cats.some((category) => category.id === categoryId);
  const invalidAmounts = parsedPrice === null || price < 0 || parsedCost === null || manualCost < 0;
  const margin = price ? ((price - cost) / price) * 100 : 0;
  const desiredMargin = catalogNumber(targetMargin);
  const suggestedPrice = cost > 0 && desiredMargin !== null && desiredMargin >= 0 && desiredMargin < 100 ? cost / (1 - desiredMargin / 100) : 0;

  const save = useMutation({
    mutationFn: (b: ProductIn) => editing === "new" ? apiPost<Product>("/products", b) : apiPut<Product>(`/products/${editing.id}`, b),
    onSuccess: () => { toast.success("Produto salvo"); inv(); onClose(); },
  });
  const addRecipe = () => {
    if (!selectedIngredient || !validRecipeQuantity) return;
    const r: RecipeItem = { ingredient_id: ingId, qty: recipeQuantity };
    setF({ ...f, recipe: [...f.recipe.filter((x) => x.ingredient_id !== ingId), r] });
    setIngId(""); setQty("");
  };

  return (
    <>
      <DialogHeader><DialogTitle className="font-heading text-white">{copySource ? `Duplicar ${copySource.name}` : editing === "new" ? "Novo produto" : `Editar ${editing.name}`}</DialogTitle></DialogHeader>
      <Tabs defaultValue="principal" className="min-h-0 min-w-0 overflow-y-auto overscroll-contain" data-testid="product-editor-tabs">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
          <TabsTrigger value="principal"><Tags /> Principal</TabsTrigger>
          <TabsTrigger value="estoque"><Box /> Estoque</TabsTrigger>
          <TabsTrigger value="ficha"><Utensils /> Ficha técnica ({f.recipe.length})</TabsTrigger>
          <TabsTrigger value="complementos"><Plus /> Complementos</TabsTrigger>
          <TabsTrigger value="perguntas"><CircleHelp /> Perguntas</TabsTrigger>
        </TabsList>
        <TabsContent value="principal" className="mt-4">
        <div className="grid gap-4 lg:grid-cols-[minmax(12rem,1fr)_3fr]">
            <div className="min-w-0 rounded-xl border border-white/10 bg-panel p-3">
              <Label className="text-xs text-zinc-400">Imagem do produto</Label>
              <div className="mt-2 flex flex-col gap-3">
                <div className="aspect-square w-full max-h-64 overflow-hidden rounded-xl border border-white/10 bg-muted">{f.image && <img src={f.image} alt="" className="size-full object-cover" data-testid="product-image-preview" />}</div>
                <div className="flex-1 space-y-2">
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-white/15 px-3 py-2 text-sm text-foreground transition-colors duration-150 hover:border-primary/50">
                    <ImagePlus className="size-4" /> Enviar foto do computador/celular
                    <input type="file" accept="image/*" className="hidden" data-testid="product-image-upload"
                      disabled={uploading}
                      onChange={async (event) => {
                        const file = event.target.files?.[0];
                        if (!file) return;
                        setUploading(true);
                        try {
                          const image = await fileToDataUrl(file);
                          setF((current) => ({ ...current, image }));
                        } catch (error) {
                          toast.error((error as Error).message);
                        } finally {
                          setUploading(false);
                        }
                      }} />
                  </label>
                  <Input value={f.image.startsWith("data:") ? "" : f.image} placeholder={f.image.startsWith("data:") ? "Foto enviada ✓ (ou cole uma URL)" : "…ou cole a URL da imagem"} onChange={(e) => setF({ ...f, image: e.target.value })} data-testid="product-image-input" />
                  {f.image && <Button type="button" variant="outline" disabled={uploading} onClick={() => setF((current) => ({ ...current, image: "" }))}><Trash2 /> Remover foto</Button>}
                </div>
              </div>
            </div>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><Label htmlFor="product-name" className="text-xs text-zinc-400">Nome</Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="mt-1" id="product-name" data-testid="product-name-input" /></div>
              <div className="sm:col-span-2"><Label htmlFor="product-description" className="text-xs text-zinc-400">Descrição</Label><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="mt-1" id="product-description" data-testid="product-description-input" /></div>
              <div>
                <Label htmlFor="product-category" className="text-xs text-zinc-400">Categoria</Label>
                <Select value={categoryId} onValueChange={(v: string) => setF({ ...f, category_id: v })}>
                  <SelectTrigger className="mt-1 w-full" id="product-category" data-testid="product-category-select"><SelectValue>{(v) => cats.find((c) => c.id === v)?.name ?? "Selecione"}</SelectValue></SelectTrigger>
                  <SelectContent>{cats.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><Label htmlFor="product-price" className="text-xs text-zinc-400">Preço de venda (R$)</Label><Input value={priceStr} inputMode="decimal" onChange={(e) => setPriceStr(formatCurrencyTyping(e.target.value))} className="mt-1 font-mono" id="product-price" data-testid="product-price-input" /></div>
              <div>
                <Label htmlFor="product-cost" className="text-xs text-zinc-400">Preço de custo (R$)</Label>
                <Input value={costStr} inputMode="decimal" placeholder={recipeCost > 0 ? `Ficha técnica: ${brl(recipeCost)}` : "0,00"} onChange={(e) => setCostStr(formatCurrencyTyping(e.target.value))} className="mt-1 font-mono" id="product-cost" data-testid="product-cost-input" />
                <p className="mt-1 text-[11px] text-zinc-500">{manualCost > 0 ? "Custo manual (substitui a ficha técnica)" : "Vazio = usa o custo da ficha técnica"}</p>
              </div>
              <div className="flex flex-col justify-center rounded-xl border border-white/5 bg-panel px-3 py-2">
                <p className="text-[11px] text-zinc-500">Lucro por unidade</p>
                <p className={cn("font-mono text-lg", price - cost >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300")} data-testid="product-profit">{brl(price - cost)} <span className="text-xs text-zinc-400">({margin.toFixed(1)}%)</span></p>
              </div>
              <div><Label htmlFor="product-code" className="text-xs text-zinc-400">Código / PLU</Label><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} className="mt-1 font-mono" id="product-code" data-testid="product-code-input" /></div>
              <div><Label htmlFor="product-barcode" className="text-xs text-zinc-400">Código de barras</Label><Input value={f.barcode ?? ""} onChange={(e) => setF({ ...f, barcode: e.target.value })} className="mt-1 font-mono" id="product-barcode" maxLength={128} autoComplete="off" /></div>
              <div>
                <Label htmlFor="product-station" className="text-xs text-zinc-400">Ambiente de produção (onde é preparado e impresso)</Label>
                <Select value={f.station || "__cat"} onValueChange={(v: string) => setF({ ...f, station: v === "__cat" ? "" : v })}>
                  <SelectTrigger className="mt-1 w-full" id="product-station" data-testid="product-station-select"><SelectValue>{(v) => (v === "__cat" ? `Da categoria (${envName(envs.data, catStation)})` : envName(envs.data, v as string))}</SelectValue></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__cat">Da categoria ({envName(envs.data, catStation)})</SelectItem>
                    {(envs.data ?? []).map((e) => <SelectItem key={e.key} value={e.key}>{e.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <label className="flex items-center gap-2 self-end rounded-xl border border-white/5 bg-panel px-3 py-2.5 text-sm text-foreground">
                <Checkbox checked={f.print_ticket} onCheckedChange={(v) => setF({ ...f, print_ticket: !!v })} data-testid="product-print-checkbox" />
                <PrinterIcon className="size-4 text-primary" /> Imprimir ticket no ambiente
              </label>
              <label className="flex items-center gap-2 text-sm text-foreground">
                <Checkbox checked={f.route_components ?? false} onCheckedChange={(v) => setF({ ...f, route_components: !!v })} />
                Encaminhar os componentes do combo aos setores de cada produto
              </label>
              <label className="flex items-center gap-2 text-sm text-foreground"><Checkbox checked={f.active} onCheckedChange={(v) => setF({ ...f, active: !!v })} data-testid="product-active-checkbox" /> Disponível para venda</label>
              <fieldset className="grid gap-2 rounded-xl border border-white/10 p-3 sm:col-span-2 sm:grid-cols-2">
                <legend className="px-1 text-sm font-medium">Disponibilidade por canal</legend>
                {CHANNELS.map(({ id, label }) => <label key={id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={channels.includes(id)} onCheckedChange={(checked) => setF({
                    ...f, channels: checked ? [...channels, id] : channels.filter((channel) => channel !== id),
                  })} /> {label}
                </label>)}
              </fieldset>
          </div>
        </div>
        </TabsContent>
        <TabsContent value="estoque" className="mt-4 rounded-xl border border-white/10 bg-panel p-5">
          <h3 className="font-semibold text-white">Controle de estoque</h3>
          <p className="mt-2 text-sm text-foreground">As entradas, compras, lotes e quantidades são controladas no módulo Estoque. A ficha técnica deste produto define os insumos consumidos nas vendas.</p>
          <label className="mt-4 block text-sm">Unidade de venda
            <select className="ml-3 rounded-md border border-white/15 bg-background p-2" value={f.sale_unit ?? "un"} onChange={(event) => setF({ ...f, sale_unit: event.target.value as ProductIn["sale_unit"], stock_ingredient_id: null })}>
              <option value="un">Unidade (un)</option><option value="kg">Quilo (kg)</option><option value="L">Litro (L)</option>
            </select>
          </label>
          <label className="mt-4 block text-sm">Item de estoque do produto acabado
            <select className="mt-1 block w-full rounded-md border border-white/15 bg-background p-2" value={f.stock_ingredient_id ?? ""}
              onChange={(event) => setF({ ...f, stock_ingredient_id: event.target.value || null })}>
              <option value="">Usar ficha técnica na baixa</option>
              {ings.filter((item) => item.unit === (f.sale_unit ?? "un")).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          {f.stock_ingredient_id && <p className="mt-2 text-xs text-zinc-400">A venda baixa o saldo do produto acabado. A ficha técnica permanece cadastrada.</p>}
          <p className="mt-2 text-xs text-zinc-400">O preço informado corresponde a uma unidade de venda. Use até quatro casas decimais para venda por quilo ou litro.</p>
        </TabsContent>
        <TabsContent value="complementos" className="mt-4">
          <OptionsEditor kind="complemento" value={f.options} routing={f.route_components ?? false} products={componentProducts} onChange={(options) => setF({ ...f, options })} />
        </TabsContent>
        <TabsContent value="perguntas" className="mt-4">
          <OptionsEditor kind="pergunta" value={f.options} routing={f.route_components ?? false} products={componentProducts} onChange={(options) => setF({ ...f, options })} />
        </TabsContent>
        <TabsContent value="ficha" className="mt-4">
      <div className="mt-2 rounded-2xl border border-white/5 bg-panel p-4">
        <p className="text-[11px] font-medium uppercase tracking-[0.15em] text-zinc-400">Ficha técnica</p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <Select value={selectedIngredient?.id ?? ""} onValueChange={(v: string) => setIngId(v)}>
            <SelectTrigger className="min-w-40 flex-1" aria-label="Insumo da ficha técnica" disabled={!ings.length} data-testid="recipe-ingredient-select"><SelectValue>{(v) => ingMap[v as string]?.name ?? "Insumo"}</SelectValue></SelectTrigger>
            <SelectContent>{ings.map((i) => <SelectItem key={i.id} value={i.id}>{i.name} ({i.unit})</SelectItem>)}</SelectContent>
          </Select>
          <Input placeholder={`Qtd${ingId ? ` (${ingMap[ingId]?.unit})` : ""}`} aria-label="Quantidade do insumo" value={qty} inputMode={selectedIngredient?.unit === "un" ? "numeric" : "decimal"} onChange={(e) => setQty(e.target.value)} className="w-28 font-mono" data-testid="recipe-qty-input" />
          <Button variant="outline" onClick={addRecipe} disabled={!selectedIngredient || !validRecipeQuantity} aria-label="Adicionar insumo à ficha técnica" data-testid="recipe-add-button"><Plus /></Button>
        </div>
        {selectedIngredient && qty.trim() && !validRecipeQuantity && <p role="status" className="mt-2 text-xs text-amber-800 dark:text-amber-300">
          {selectedIngredient.unit === "un" ? "Informe um número inteiro maior que zero." : "Informe uma quantidade maior que zero."}
        </p>}
        <ul className="mt-3 space-y-1.5">
          {f.recipe.map((r) => {
            const i = ingMap[r.ingredient_id];
            return (
              <li key={r.ingredient_id} className="flex items-center justify-between text-sm" data-testid={`recipe-line-${r.ingredient_id}`}>
                <span className="text-foreground">{i?.name ?? "?"} · <span className="font-mono text-zinc-400">{r.qty} {i?.unit}</span></span>
                <span className="flex items-center gap-2 font-mono text-foreground">{brl((i?.cost_per_unit ?? 0) * r.qty)}
                  <button type="button" onClick={() => setF({ ...f, recipe: f.recipe.filter((x) => x.ingredient_id !== r.ingredient_id) })}><Trash2 className="size-3.5 text-zinc-500" /></button>
                </span>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/5 pt-3 text-center">
          <div><p className="text-[10px] uppercase text-zinc-500">{manualCost > 0 ? "Custo (manual)" : "CMV ficha"}</p><p className="font-mono text-white" data-testid="recipe-cost">{brl(cost)}</p></div>
          <div><p className="text-[10px] uppercase text-zinc-500">Margem</p><p className={cn("font-mono", margin >= 65 ? "text-emerald-700 dark:text-emerald-300" : "text-amber-800 dark:text-amber-300")} data-testid="recipe-margin">{margin.toFixed(1)}%</p></div>
          <div><p className="text-[10px] uppercase text-zinc-500">Preço sugerido</p><p className="font-mono text-primary" data-testid="suggested-price">{brl(suggestedPrice)}</p></div>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2"><div><Label>Margem bruta desejada (%)</Label><Input className="mt-1 w-28" inputMode="decimal" value={targetMargin} onChange={(e) => setTargetMargin(e.target.value)} data-testid="target-margin" /></div><Button type="button" variant="outline" disabled={!suggestedPrice || suggestedPrice > 1000000} onClick={() => setPriceStr(suggestedPrice.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }))} data-testid="apply-suggested-price">Aplicar preço sugerido</Button></div>
        {cost > 0 && price > 0 && desiredMargin !== null && margin < desiredMargin && <p className="mt-2 text-xs text-amber-800 dark:text-amber-300" role="status">Atenção: margem atual de {margin.toFixed(1)}% abaixo da meta de {desiredMargin}%.</p>}
        <p className="mt-2 text-xs text-zinc-400">Custo calculado pela ficha técnica e preços atuais dos insumos, salvo quando houver custo manual. Margem bruta não inclui impostos, taxas e despesas fixas.</p>
      </div>
        </TabsContent>
      </Tabs>
      <footer className="min-w-0 space-y-1 border-t border-border pt-2">
      {!f.name.trim() && <p className="text-sm text-zinc-400">Informe o nome do produto.</p>}
      {!categoryExists && <p className="text-sm text-amber-800 dark:text-amber-300">{cats.length ? "Selecione uma categoria válida." : "Cadastre uma categoria na aba Categorias antes de salvar o produto."}</p>}
      {invalidAmounts && <p className="text-sm text-amber-800 dark:text-amber-300">Informe um preço válido. Preço e custo devem ser zero ou maiores.</p>}
      {missingComponents && <p role="alert" className="text-sm">Vincule um produto a pelo menos uma opção do combo.</p>}
      {invalidOptions && <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">Revise Complementos e Perguntas. Cada grupo precisa de nome e de pelo menos uma opção com nome e preço válido.</p>}
      {copySource && <p className="text-sm text-zinc-400">A cópia começa inativa e com o código em branco. Revise antes de salvar.</p>}
      {save.isError && <p role="alert" className="text-sm text-destructive">{errMsg(save.error)}</p>}
      <Button className="mt-2 h-11" disabled={!f.name.trim() || !categoryExists || invalidAmounts || invalidOptions || missingComponents || uploading || save.isPending} onClick={() => save.mutate({ ...f, category_id: categoryId, name: f.name.trim(), code: f.code.trim(), price, cost_price: manualCost })} data-testid="product-save-button">{save.isPending ? "Salvando…" : "Salvar produto"}</Button>
      </footer>
    </>
  );
}

function OptionsEditor({ kind, value, routing, products, onChange }: {
  kind: NonNullable<OptionGroup["kind"]>;
  value: OptionGroup[];
  routing: boolean;
  products: Product[];
  onChange: (options: OptionGroup[]) => void;
}) {
  const update = (index: number, patch: Partial<OptionGroup>) =>
    onChange(value.map((group, i) => i === index ? { ...group, ...patch } : group));
  const isQuestion = kind === "pergunta";
  return (
    <div className="space-y-3 rounded-xl border border-white/10 bg-panel p-4">
      <Button type="button" variant="outline" onClick={() => onChange([...value, { kind, name: "", required: isQuestion, multi: false, choices: [{ name: "", price: 0 }] }])}>
        <Plus /> {isQuestion ? "Adicionar pergunta" : "Adicionar grupo de complementos"}
      </Button>
      {value.map((group, index) => (group.kind ?? "complemento") === kind && (
        <div key={index} className="space-y-3 rounded-lg border border-white/10 p-3">
          <div className="flex gap-2">
            <Input aria-label="Nome do grupo" placeholder={isQuestion ? "Ex.: Qual o ponto da carne?" : "Ex.: Adicionais"} value={group.name} onChange={(event) => update(index, { name: event.target.value })} />
            <Button type="button" size="icon-sm" variant="ghost" aria-label="Remover grupo" onClick={() => onChange(value.filter((_, i) => i !== index))}><Trash2 /></Button>
          </div>
          {group.choices.map((choice, choiceIndex) => (
            <div key={choiceIndex} className="flex flex-wrap items-center gap-2">
              <Input className="min-w-28 flex-1" aria-label="Nome da opção" placeholder="Opção" value={choice.name} onChange={(event) => update(index, { choices: group.choices.map((entry, i) => i === choiceIndex ? { ...entry, name: event.target.value } : entry) })} />
              <Input className="w-24" aria-label="Acréscimo em reais" type="number" min="0" step="0.01" value={Number.isFinite(choice.price) ? choice.price : ""} onChange={(event) => update(index, { choices: group.choices.map((entry, i) => i === choiceIndex ? { ...entry, price: event.target.validity.badInput ? NaN : Number(event.target.value) } : entry) })} />
              {routing && <label className="text-xs">Produto do componente
                <select className="block max-w-52 rounded-md border border-white/15 bg-background p-2"
                  value={choice.product_id ?? ""}
                  onChange={(event) => update(index, { choices: group.choices.map((entry, i) =>
                    i === choiceIndex ? { ...entry, product_id: event.target.value || null } : entry) })}>
                  <option value="">Sem vínculo</option>
                  {products.map((product) => <option key={product.id} value={product.id} disabled={!product.active}>{product.name}</option>)}
                </select>
              </label>}
              {routing && choice.product_id && <label className="text-xs">Qtd. por combo
                <Input className="w-24" type="number" min="0.0001" max="10000" step="0.0001"
                  value={Number.isNaN(choice.component_qty) ? "" : choice.component_qty ?? 1}
                  onChange={(event) => update(index, { choices: group.choices.map((entry, i) =>
                    i === choiceIndex ? { ...entry, component_qty: event.target.valueAsNumber } : entry) })} />
              </label>}
              <Button type="button" size="icon-sm" variant="ghost" aria-label="Remover opção" onClick={() => update(index, { choices: group.choices.filter((_, i) => i !== choiceIndex) })}><Trash2 /></Button>
            </div>
          ))}
          <Button type="button" size="xs" variant="outline" onClick={() => update(index, { choices: [...group.choices, { name: "", price: 0 }] })}><Plus /> Adicionar opção</Button>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2"><Checkbox checked={group.required} onCheckedChange={(checked) => update(index, { required: !!checked })} /> Obrigatório</label>
            <label className="flex items-center gap-2"><Checkbox checked={group.multi} onCheckedChange={(checked) => update(index, { multi: !!checked })} /> Permite várias escolhas</label>
          </div>
        </div>
      ))}
    </div>
  );
}

function Ambientes() {
  const envs = useEnvironments();
  const [f, setF] = useState<EnvironmentIn>({ name: "", auto_print: true, sort: 0 });
  const invE = () => void queryClient.invalidateQueries({ queryKey: ["environments"] });
  const create = useMutation({
    mutationFn: () => apiPost<Environment>("/environments", { ...f, sort: envs.data?.length ?? 0 }),
    onSuccess: () => { toast.success("Ambiente criado"); setF({ name: "", auto_print: true, sort: 0 }); invE(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const upd = useMutation({ mutationFn: (e: Environment) => apiPut<Environment>(`/environments/${e.id}`, { name: e.name, auto_print: e.auto_print, sort: e.sort }), onSuccess: invE, onError: (e) => toast.error(errMsg(e)) });
  const del = useMutation({ mutationFn: (id: string) => apiDelete(`/environments/${id}`), onSuccess: () => { toast.success("Ambiente removido"); invE(); }, onError: (e) => toast.error(errMsg(e)) });
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="grid gap-2 sm:grid-cols-2">
        {(envs.data ?? []).map((e) => (
          <div key={e.id} className="rounded-xl border border-white/5 bg-panel px-4 py-3" data-testid={`env-row-${e.key}`}>
            <div className="flex items-center justify-between">
              <p className="font-medium text-white">{e.name}</p>
              <Button size="icon-sm" variant="ghost" onClick={() => window.confirm(`Excluir ${e.name}?`) && del.mutate(e.id)} data-testid={`env-delete-${e.key}`}><Trash2 /></Button>
            </div>
            <label className="mt-1 flex items-center gap-2 text-xs text-zinc-400">
              <Checkbox checked={e.auto_print} onCheckedChange={(v) => upd.mutate({ ...e, auto_print: !!v })} data-testid={`env-auto-${e.key}`} /> Imprimir automaticamente ao chegar pedido
            </label>
          </div>
        ))}
      </div>
      <div className="space-y-3 rounded-2xl border border-white/5 bg-panel p-4">
        <p className="text-sm font-medium text-white">Novo ambiente</p>
        <p className="text-xs text-zinc-500">Ex.: Churrasqueira, Bar, Cozinha, Sobremesas. Vincule uma impressora em Configurações → Impressoras.</p>
        <Input placeholder="Nome do ambiente" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="env-name-input" />
        <label className="flex items-center gap-2 text-sm text-foreground"><Checkbox checked={f.auto_print} onCheckedChange={(v) => setF({ ...f, auto_print: !!v })} data-testid="env-auto-new" /> Impressão automática</label>
        <Button className="w-full" disabled={f.name.trim().length < 2 || create.isPending} onClick={() => create.mutate()} data-testid="env-save-button">Salvar ambiente</Button>
      </div>
    </div>
  );
}
