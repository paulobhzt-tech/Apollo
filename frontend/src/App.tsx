import { Component, lazy, Suspense, type ReactNode } from "react";
import PwaUpdateNotice from "@/components/PwaUpdateNotice";
import { DisplayPreferences } from "@/components/DisplayPreferences";
import { Routes, Route, Navigate, Outlet, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import Login from "@/pages/Login";
import AppShell from "@/components/AppShell";
import { NAV, homeFor, useMe } from "@/lib/auth";

import { useSessionLock } from "@/lib/session";

const OfflineTables = lazy(() => import("@/pages/OfflineTables"));
const Auditoria = lazy(() => import("@/pages/Auditoria"));
const HomologacaoFisica = lazy(() => import("@/pages/HomologacaoFisica"));
const ApolloIA = lazy(() => import("@/pages/ApolloIA"));
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const Pdv = lazy(() => import("@/pages/Pdv"));
const Mesas = lazy(() => import("@/pages/Mesas"));
const AdminMobile = lazy(() => import("@/pages/AdminMobile"));
const Kds = lazy(() => import("@/pages/Kds"));
const Delivery = lazy(() => import("@/pages/Delivery"));
const Caixa = lazy(() => import("@/pages/Caixa"));
const Notas = lazy(() => import("@/pages/Notas"));
const Produtos = lazy(() => import("@/pages/Produtos"));
const Estoque = lazy(() => import("@/pages/Estoque"));
const Financeiro = lazy(() => import("@/pages/Financeiro"));
const MusicaAoVivo = lazy(() => import("@/pages/MusicaAoVivo"));
const Funcionarios = lazy(() => import("@/pages/Funcionarios"));
const QrCodes = lazy(() => import("@/pages/QrCodes"));
const Cardapio = lazy(() => import("@/pages/Cardapio"));
const PedirDelivery = lazy(() => import("@/pages/PedirDelivery"));
const Vendas = lazy(() => import("@/pages/Vendas"));
const Fiado = lazy(() => import("@/pages/Fiado"));
const Config = lazy(() => import("@/pages/Config"));
const Impressao = lazy(() => import("@/pages/Impressao"));
const Pessoas = lazy(() => import("@/pages/Pessoas"));
const Contas = lazy(() => import("@/pages/Contas"));
const FinCadastros = lazy(() => import("@/pages/FinCadastros"));

function AuthenticatedRoutes() {
  const locked = useSessionLock();
  return locked ? <Navigate to="/login" replace /> : <SessionRoutes />;
}

function SessionRoutes() {
  const { data, isLoading, isError } = useMe();
  const { pathname } = useLocation();
  if (isLoading) return <div role="status" className="p-4">Carregando…</div>;
  if (!data || isError) return <Navigate to="/login" replace />;
  const path = pathname.replace(/\/+$/, "").toLowerCase() || "/";
  const item = NAV.find((entry) => entry.to === (path === "/fornecedores" ? "/clientes" : path));
  if (path !== "/" && item && !item.roles.includes(data.role)) return <AppShell roles={item.roles}>{null}</AppShell>;
  return <Outlet key={data.id} />;
}

function Home() {
  const { data: me, isLoading, isError } = useMe();
  if (isLoading) return null;
  if (isError || !me) return <Navigate to="/login" replace />;
  return me.role === "admin" || me.role === "caixa" ? <Dashboard /> : <Navigate to={homeFor(me.role)} replace />;
}

function DemoNotice() {
  const { data } = useQuery({
    queryKey: ["demo-status"],
    queryFn: () => apiGet<{ demo: boolean }>("/demo-status"),
    retry: false,
    staleTime: 60000,
  });
  if (!data?.demo) return null;
  return (
    <div role="status" className="relative z-50 bg-amber-500 px-4 py-2 text-center text-sm font-semibold text-black" data-testid="demo-notice">
      DEMONSTRAÇÃO APOLLO — DADOS FICTÍCIOS · NÃO USE PARA VENDAS REAIS
    </div>
  );
}

class RouteLoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section role="alert" className="mx-auto max-w-lg p-4">
        <h1 className="text-lg font-semibold">Módulo indisponível</h1>
        <p className="my-2 text-sm">Confira a conexão e recarregue para tentar abrir o módulo novamente.</p>
        <button type="button" onClick={() => window.location.reload()}
          className="rounded-md bg-primary px-3 py-2 text-primary-foreground">Recarregar Apollo</button>
      </section>
    );
  }
}

// One <Route> per page in src/pages; BrowserRouter already wraps this in main.tsx.
export default function App() {
  return (
    <DisplayPreferences>
    <div className="apollo-frame">
    <DemoNotice />
    <PwaUpdateNotice />
    <div className="apollo-route">
    <RouteLoadBoundary>
    <Suspense fallback={<div role="status" className="p-4">Carregando módulo…</div>}>
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/mesas-offline" element={<OfflineTables />} />
      <Route path="/cardapio/:tableId" element={<Cardapio />} />
      <Route path="/pedir" element={<PedirDelivery />} />
      <Route element={<AuthenticatedRoutes />}>
        <Route path="/" element={<Home />} />
        <Route path="/pdv" element={<Pdv />} />
        <Route path="/auditoria" element={<Auditoria />} />
        <Route path="/homologacao-fisica" element={<HomologacaoFisica />} />
        <Route path="/apollo-ia" element={<ApolloIA />} />
        <Route path="/mesas" element={<Mesas />} />
        <Route path="/admin-mobile" element={<AdminMobile />} />
        <Route path="/comanda-mobile" element={<Mesas />} />
        <Route path="/cozinha" element={<Kds />} />
        <Route path="/delivery" element={<Delivery />} />
        <Route path="/caixa" element={<Caixa />} />
        <Route path="/vendas" element={<Vendas />} />
        <Route path="/fiado" element={<Fiado />} />
        <Route path="/config" element={<Config />} />
        <Route path="/impressao" element={<Impressao />} />
        <Route path="/clientes" element={<Pessoas />} />
        <Route path="/contas-pagar" element={<Contas />} />
        <Route path="/contas-receber" element={<Contas />} />
        <Route path="/categorias-contas" element={<FinCadastros />} />
        <Route path="/formas-pagamento" element={<FinCadastros />} />
        <Route path="/fornecedores" element={<Pessoas />} />
        <Route path="/notas" element={<Notas />} />
        <Route path="/produtos" element={<Produtos />} />
        <Route path="/estoque" element={<Estoque />} />
        <Route path="/financeiro" element={<Financeiro />} />
        <Route path="/musica-ao-vivo" element={<MusicaAoVivo />} />
        <Route path="/funcionarios" element={<Funcionarios />} />
        <Route path="/qrcodes" element={<QrCodes />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
    </RouteLoadBoundary>
    </div>
    </div>
    </DisplayPreferences>
  );
}
