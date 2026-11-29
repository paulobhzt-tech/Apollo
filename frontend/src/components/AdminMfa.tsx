import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg, fmtTime } from "@/lib/format";
import { endSession } from "@/lib/session";
import type { Employee } from "@/lib/types";

export type MfaMode = "enroll" | "challenge";
type Enrollment = { secret: string; uri: string };
type MfaResult = { employee: Employee; recovery_codes?: string[] } | { mfa: "enroll" };

export function AdminMfaLogin({ mode, onComplete, onCancel, onEnroll }: {
  mode: MfaMode;
  onComplete: (employee: Employee) => void;
  onCancel: () => void;
  onEnroll: () => void;
}) {
  const [enrollment, setEnrollment] = useState<Enrollment>();
  const [confirmed, setConfirmed] = useState<{ employee: Employee; codes: string[] }>();
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (mode !== "enroll") return;
    const controller = new AbortController();
    void apiPost<Enrollment>("/auth/mfa/enrollment", undefined, controller.signal)
      .then(setEnrollment)
      .catch((e: unknown) => { if (!controller.signal.aborted) setError(errMsg(e)); });
    return () => controller.abort();
  }, [mode]);

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const result = mode === "enroll"
        ? await apiPost<MfaResult>("/auth/mfa/confirm", { code })
        : await apiPost<MfaResult>("/auth/mfa/challenge", { code, method: recovery ? "recovery" : "totp" });
      setEnrollment(undefined);
      if ("mfa" in result) {
        setRecovery(false);
        onEnroll();
      } else if (result.recovery_codes) {
        setConfirmed({ employee: result.employee, codes: result.recovery_codes });
      } else {
        onComplete(result.employee);
      }
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setCode("");
      setBusy(false);
    }
  }

  if (confirmed) {
    return <section className="space-y-3" aria-label="Códigos de recuperação">
      <h2 className="font-semibold">Guarde os códigos de recuperação</h2>
      <p className="text-sm text-muted-foreground">Copie os códigos para um local seguro. Eles aparecem apenas agora. Ao usar um deles, você precisará cadastrar um novo autenticador.</p>
      <ul className="select-all rounded border bg-elevated p-3 font-mono text-xs">
        {confirmed.codes.map((value) => <li key={value}>{value}</li>)}
      </ul>
      <Button onClick={() => onComplete(confirmed.employee)}>Concluir acesso</Button>
    </section>;
  }

  return <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
    <h2 className="font-semibold">{mode === "enroll" ? "Cadastrar autenticador" : "Confirmar acesso administrativo"}</h2>
    {enrollment && <>
      <p className="text-sm text-muted-foreground">Escaneie o QR Code no aplicativo autenticador ou digite a chave manualmente.</p>
      <div className="w-fit rounded bg-white p-2"><QRCodeSVG value={enrollment.uri} role="img" title="QR Code do autenticador" /></div>
      <p className="select-all break-all font-mono text-xs" data-testid="mfa-enrollment-secret">{enrollment.secret}</p>
    </>}
    {(mode === "challenge" || enrollment) && <>
      <label htmlFor="mfa-code" className="block text-sm">{recovery ? "Código de recuperação" : "Código do autenticador"}</label>
      <Input id="mfa-code" autoComplete="one-time-code" inputMode={recovery ? "text" : "numeric"}
        value={code} maxLength={recovery ? 64 : 6} onChange={(event) => setCode(event.target.value)} />
      <Button type="submit" disabled={busy || !code.trim()}>Confirmar</Button>
    </>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-3">
      {mode === "challenge" && <Button type="button" variant="outline" disabled={busy} onClick={() => {
        setRecovery(!recovery);
        setCode("");
        setError("");
      }}>{recovery ? "Usar autenticador" : "Usar código de recuperação"}</Button>}
      <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Voltar ao login</Button>
    </div>
    {recovery && <p className="text-sm text-muted-foreground">Se perdeu todos os códigos, solicite a recuperação ao responsável pelo servidor.</p>}
  </form>;
}

export function AdminSecurity() {
  const [recent, setRecent] = useState<string>();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reset, setReset] = useState(false);
  const nav = useNavigate();

  useEffect(() => {
    const controller = new AbortController();
    void apiGet<{ recent_until: string }>("/auth/mfa/status", controller.signal)
      .then((result) => setRecent(result.recent_until))
      .catch((e: unknown) => { if (!controller.signal.aborted) setError(errMsg(e)); });
    return () => controller.abort();
  }, []);

  async function submit(replace: boolean) {
    setBusy(true);
    setError("");
    try {
      if (replace) {
        await apiPost("/auth/mfa/reset");
        endSession();
        nav("/login", { replace: true });
      } else {
        const result = await apiPost<{ recent_until: string }>("/auth/mfa/step-up", { password, code });
        setRecent(result.recent_until);
      }
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setPassword("");
      setCode("");
      setBusy(false);
    }
  }

  return <section className="max-w-xl space-y-4 rounded border border-border bg-panel p-4">
    <h2 className="font-semibold">Segurança da Informação</h2>
    <p className="text-sm">Autenticador administrativo ativo. Confirme sua senha e um código atual para liberar operações sensíveis por cinco minutos.</p>
    {recent && new Date(recent).getTime() > Date.now() && <p role="status" className="text-sm">Autenticação reforçada válida até {fmtTime(recent)}.</p>}
    <form className="grid gap-2" onSubmit={(event) => { event.preventDefault(); void submit(false); }}>
      <label htmlFor="step-up-password" className="text-sm">Senha atual</label>
      <Input id="step-up-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
      <label htmlFor="step-up-code" className="text-sm">Código do autenticador</label>
      <Input id="step-up-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(event) => setCode(event.target.value)} />
      <Button className="w-fit" type="submit" disabled={busy || !password || code.length !== 6}>Confirmar autenticação</Button>
    </form>
    <Button variant="outline" disabled={busy} onClick={() => setReset(!reset)}>Trocar autenticador</Button>
    {reset && <div className="space-y-2">
      <p className="text-sm">A troca encerra todas as suas sessões e invalida os códigos de recuperação. Cadastre o novo autenticador no próximo login.</p>
      <Button variant="destructive" disabled={busy} onClick={() => void submit(true)}>Revogar sessões e trocar</Button>
    </div>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <p className="text-sm text-muted-foreground">Recuperação por e-mail pendente. Use um código de recuperação no login ou contate o responsável pelo servidor.</p>
  </section>;
}
