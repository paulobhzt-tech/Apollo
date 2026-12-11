import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMe } from "@/lib/auth";
import { apiGet } from "@/lib/api";
import type { Product, Category, Environment } from "@/lib/types";

type Row = { id: string; name: string; category_id?: string; station?: string; key?: string; code?: string; barcode?: string; price?: number; cost_price?: number; active?: boolean; image?: string };
type Catalog = { environments: Row[]; categories: Row[]; products: Row[] };
type Plan = { format: string; scope: string; documents: Catalog; warnings: { code: string }[] };
type Package = { plan: Plan; sha256: string };
const collections = ["environments", "categories", "products"] as const;
const norm = (v: string) => v.normalize("NFKC").trim().toLowerCase();
const validMoney = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 99999999.99 && Math.abs(v * 100 - Math.round(v * 100)) < 0.00001;
const safeImage = (v: unknown) => typeof v === "string" && (v === "" || (v.length <= 1400000 && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)));
function validate(value: Package) {
  const p = value?.plan;
  if (p?.format !== "apollo_consumer_lab_v1" || !/^[a-f0-9]{64}$/.test(value.sha256) || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(p.scope) || !Array.isArray(p.warnings)) throw new Error("Pacote de migração inválido.");
  for (const key of collections) {
    const rows = p.documents?.[key];
    if (!Array.isArray(rows) || rows.length > 2000) throw new Error("Coleção inválida.");
    const ids = new Set<string>(), names = new Set<string>();
    for (const r of rows) {
      if (!r || typeof r.id !== "string" || !/^[a-f0-9-]{36}$/.test(r.id) || typeof r.name !== "string" || !r.name.trim() || r.name.length > 250 || ids.has(r.id) || names.has(norm(r.name))) throw new Error("Cadastro inválido ou duplicado.");
      ids.add(r.id); names.add(norm(r.name));
    }
  }
  const cats = new Set(p.documents.categories.map(r => r.id));
  const sectors = new Set(p.documents.environments.map(r => r.key));
  const codes = new Set<string>();
  for (const r of p.documents.products) {
    if (!cats.has(r.category_id ?? "") || (r.station && !sectors.has(r.station)) || !validMoney(r.price) || !validMoney(r.cost_price) || typeof r.active !== "boolean" || (r.active && r.price === 0) || !safeImage(r.image) || typeof r.code !== "string" || !r.code.trim() || typeof r.barcode !== "string") throw new Error("Produto com preço, foto, setor ou categoria inválida.");
    for (const code of [r.code, r.barcode].filter(Boolean).map(norm)) {
      if (codes.has(code)) throw new Error("Código ou código de barras duplicado.");
      codes.add(code);
    }
  }
}
function matches(a: Row, b: Row) {
  return a.id === b.id || norm(a.name) === norm(b.name) || (!!a.key && a.key === b.key) ||
    [a.code, a.barcode].filter(Boolean).some(c => [b.code, b.barcode].filter(Boolean).some(d => norm(c!) === norm(d!)));
}
export default function ConsumerImport() {
  const { data: me } = useMe();
  const [pkg, setPkg] = useState<Package | null>(null);
  const [raw, setRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("all");
  const [conflicts, setConflicts] = useState<string[] | null>(null);
  const [approved, setApproved] = useState(false);
  const [simulated, setSimulated] = useState(false);
  const [notice, setNotice] = useState("");
  const reset = () => { setPkg(null); setRaw(""); setConflicts(null); setApproved(false); setSimulated(false); setError(""); setNotice(""); };
  if (me?.role !== "admin") return <p role="alert">Importação disponível somente para administradores.</p>;
  const docs = pkg?.plan.documents;
  const filtered = docs?.products.filter(r => norm(r.name + " " + r.code + " " + r.barcode).includes(norm(search)) && (!category || r.category_id === category) && (status === "all" || (status === "active" ? r.active : status === "inactive" ? !r.active : !r.image))) ?? [];
  async function read(file: File) {
    reset(); setBusy(true);
    try {
      if (file.size > 24 * 1024 * 1024) throw new Error("Arquivo excede 24 MB.");
      const content = await file.text();
      const value = JSON.parse(content) as Package;
      validate(value);
      // Python emits integral floats as 1.0; verify the original canonical plan
      // through the CLI before any durable laboratory transaction.
      setPkg(value); setRaw(content);
    } catch (e) { setError(e instanceof Error ? e.message : "Arquivo inválido."); }
    finally { setBusy(false); }
  }
  async function check() {
    if (!docs) return;
    setBusy(true); setError(""); setApproved(false); setConflicts(null);
    try {
      const [environments, categories, products] = await Promise.all([apiGet<Environment[]>("/environments"), apiGet<Category[]>("/categories"), apiGet<Product[]>("/products")]);
      if (environments.length >= 200 || categories.length >= 500 || products.length >= 2000) throw new Error("Inventário atingiu o limite de consulta; revisão manual necessária.");
      const existing: Catalog = { environments, categories, products };
      setConflicts(collections.flatMap(k => docs[k].filter(r => existing[k].some(e => matches(r, e))).map(r => k + ": " + r.name)));
    } catch { setError("Não foi possível conferir os cadastros atuais. Nenhuma gravação realizada."); }
    finally { setBusy(false); }
  }
  function download() {
    if (!pkg || !approved || conflicts?.length !== 0 || !simulated) return;
    const url = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "apollo-consumer-plano-revisado.json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className="min-w-0 space-y-4 rounded border border-border bg-panel p-3" data-testid="consumer-import">
    <h2 className="text-lg font-semibold">Apollo Importador Consumer</h2>
    <p className="text-sm">Prévia privada e simulação local. Esta tela não grava no banco. A execução transacional e o rollback reais continuam exclusivos do importador de laboratório.</p>
    <label className="block text-sm">Pacote JSON preparado pelo importador
      <input className="block max-w-full mt-1" type="file" accept=".json,application/json" disabled={busy || simulated} data-testid="consumer-upload" onChange={e => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ""; }} />
    </label>
    {error && <p role="alert" className="text-destructive break-words">{error}</p>}
    {docs && pkg && <>
      <p role="status">{docs.products.length} produtos · {docs.categories.length} categorias · {docs.environments.length} setores · {docs.products.filter(r => r.image).length} fotos</p>
      <p className="text-xs break-all">Manifesto informado: {pkg.sha256} (integridade criptográfica será conferida pelo CLI antes da execução).</p>
      <p className="text-sm">{pkg.plan.warnings.length} avisos de origem. Estoque, vendas, clientes e senhas não fazem parte desta migração.</p>
      <div className="flex flex-wrap gap-2">
        <Input aria-label="Pesquisar produtos" value={search} onChange={e => setSearch(e.target.value)} placeholder="Nome ou código" className="max-w-xs" />
        <select aria-label="Filtrar categoria" className="max-w-full rounded border bg-background p-2" value={category} onChange={e => setCategory(e.target.value)}><option value="">Todas as categorias</option>{docs.categories.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
        <select aria-label="Filtrar situação" className="rounded border bg-background p-2" value={status} onChange={e => setStatus(e.target.value)}><option value="all">Todos</option><option value="active">Ativos</option><option value="inactive">Inativos</option><option value="no-photo">Sem foto</option></select>
      </div>
      <p className="text-sm">{filtered.length} produtos na seleção</p>
      <div className="grid max-h-96 gap-2 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">{filtered.map(r => <article key={r.id} className="min-w-0 rounded border border-border p-2">
        {r.image && <img src={r.image} alt="" loading="lazy" className="size-16 rounded object-cover" />}
        <p className="font-medium break-words">{r.name}</p><p className="text-xs break-words">{r.code} · {r.active ? "Ativo" : "Inativo"}</p><p className="text-sm">Venda: {r.price?.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} · Custo: {r.cost_price?.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</p>
      </article>)}</div>
      <Button disabled={busy || simulated} onClick={() => void check()}>Conferir duplicidades no cadastro atual</Button>
      {conflicts !== null && <div role="status"><p>{conflicts.length} possíveis conflitos. Nenhum registro existente será sobrescrito.</p>{conflicts.length > 0 && <ul className="max-h-40 overflow-auto text-sm">{conflicts.map((c,i) => <li key={i} className="break-words">{c}</li>)}</ul>}</div>}
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={approved} disabled={busy || conflicts?.length !== 0 || simulated} onChange={e => setApproved(e.target.checked)} /> Aprovo somente a simulação local do catálogo completo.</label>
      <div className="flex flex-wrap gap-2">
        <Button disabled={!approved || conflicts?.length !== 0 || simulated || busy} onClick={() => { setSimulated(true); setNotice("Simulação local concluída. Nenhum registro gravado."); }}>Simular importação</Button>
        <Button variant="outline" disabled={!simulated} onClick={() => { setSimulated(false); setApproved(false); setConflicts(null); setNotice("Simulação revertida. Banco inalterado."); }}>Reverter simulação</Button>
        <Button variant="outline" disabled={!simulated || !approved} onClick={download}>Baixar pacote revisado</Button>
        <Button variant="ghost" disabled={busy || simulated} onClick={reset}>Limpar prévia</Button>
      </div>
      {notice && <p role="status">{notice}</p>}
    </>}
  </section>;
}
