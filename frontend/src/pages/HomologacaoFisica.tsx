import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import HomologationPrintTests from "@/components/HomologationPrintTests";
import AppShell, { PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiGet, apiPost } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { errMsg, fmtDateTime, uid } from "@/lib/format";

const PATH = "/physical-homologation";
const STATUS = { approved: "Aprovado", failed: "Reprovado", repeat: "Repetir" } as const;
type Status = keyof typeof STATUS;
type Scenario = { id: string; title: string; instructions: string; expected: string };
type AttemptInput = { sha: string; id: string; scenario: string; equipment: string; operating_system: string; equipment_version: string; observed: string; evidence: string; status: Status };
type Attempt = Omit<AttemptInput, "equipment_version" | "operating_system"> & {
  equipment_version?: string;
  operating_system?: string;
  expected?: string;
  operator: string;
  operator_id: string;
  recorded_at: string;
};
type Report = { sha: string; scenarios: Scenario[]; archived_scenarios: Scenario[]; attempts: Attempt[] };

function exportReport(report: Report) {
  const scenarios = [...report.scenarios, ...report.archived_scenarios].map(scenario => {
    const attempts = report.attempts.filter(attempt => attempt.scenario === scenario.id);
    return { ...scenario, status: attempts.at(-1)?.status ?? "pending", attempts };
  });
  const content = { sha: report.sha, exported_at: new Date().toISOString(), scenarios };
  const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `homologacao-fisica-${report.sha.slice(0, 12)}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function HomologacaoFisica() {
  const { data: me } = useMe();
  const [scenarioId, setScenarioId] = useState("windows");
  const lastRequest = useRef<{ fingerprint: string; id: string } | null>(null);
  const report = useQuery({
    queryKey: ["physical-homologation"],
    queryFn: ({ signal }) => apiGet<Report>(PATH, signal),
    enabled: me?.role === "admin",
    retry: false,
  });
  const save = useMutation({
    mutationFn: (attempt: AttemptInput) => apiPost<Attempt>(PATH, attempt),
    onSuccess: () => report.refetch(),
  });
  const currentScenario = report.data?.scenarios.find(item => item.id === scenarioId);
  const scenario = currentScenario ?? report.data?.archived_scenarios.find(item => item.id === scenarioId);
  const attempts = report.data?.attempts.filter(attempt => attempt.scenario === scenarioId) ?? [];
  const position = report.data?.scenarios.findIndex(item => item.id === scenarioId) ?? -1;
  const nextScenario = position >= 0 ? report.data?.scenarios[position + 1] : undefined;

  function chooseScenario(id: string) {
    setScenarioId(id);
    save.reset();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!report.data || !currentScenario) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const data = {
      scenario: scenarioId,
      sha: report.data.sha,
      status: fields.get("status") as Status,
      equipment: String(fields.get("equipment")).trim(),
      operating_system: String(fields.get("operating_system")).trim(),
      equipment_version: String(fields.get("equipment_version")).trim(),
      observed: String(fields.get("observed")).trim(),
      evidence: String(fields.get("evidence")).trim(),
    };
    const fingerprint = JSON.stringify(data);
    const previous = lastRequest.current;
    const id = previous?.fingerprint === fingerprint ? previous.id : uid();
    lastRequest.current = { fingerprint, id };
    try {
      await save.mutateAsync({ ...data, id });
      form.reset();
      lastRequest.current = null;
    } catch {
      // Keep the inputs and request ID for a safe retry after a lost response.
    }
  }

  return <AppShell roles={["admin"]}>
    <PageHeader title="Homologação física" subtitle="Registre ensaios com dados fictícios e evidências do equipamento testado." />
    {report.isLoading && <p role="status">Carregando cenários…</p>}
    {report.isError && <p role="alert">{errMsg(report.error)}</p>}
    {report.data && scenario && <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 break-all text-sm">SHA da candidata <code>{report.data.sha}</code></p>
        <Button variant="outline" onClick={() => report.data && exportReport(report.data)} disabled={report.isFetching}>Exportar relatório JSON</Button>
      </div>
      <p className="text-sm">No laboratório com dados fictícios, siga a ordem dos cenários, confira o resultado esperado no equipamento e registre a evidência. Repita o teste após corrigir uma divergência.</p>
      {["epson", "cut", "copies"].includes(scenario.id) && <HomologationPrintTests />}
      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-label="Registrar ensaio" className="min-w-0 space-y-3 rounded-lg border p-4">
          <label className="grid gap-1 text-sm">Cenário
            <select className="rounded-md border bg-background p-2" value={scenarioId} disabled={save.isPending}
              onChange={event => chooseScenario(event.target.value)}>
              {report.data.scenarios.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {item.title}</option>)}
              {report.data.archived_scenarios.length > 0 && <optgroup label="Cenários anteriores">
                {report.data.archived_scenarios.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
              </optgroup>}
            </select>
          </label>
          <p className="text-sm">{scenario.instructions}</p>
          <div className="text-sm"><h2 className="font-semibold">Resultado esperado</h2><p>{scenario.expected}</p></div>
          {currentScenario && <form key={scenario.id} className="space-y-3" onSubmit={submit}>
            <fieldset disabled={save.isPending} className="space-y-3">
              <label className="grid gap-1 text-sm">Equipamento
                <Input name="equipment" required minLength={2} maxLength={160} />
              </label>
              <label className="grid gap-1 text-sm">Sistema operacional
                <Input name="operating_system" required maxLength={160} placeholder="Ex.: Windows 11, Android, iOS ou Linux" />
              </label>
              <label className="grid gap-1 text-sm">Versão do equipamento ou ambiente
                <Input name="equipment_version" required maxLength={160} />
              </label>
              <label className="grid gap-1 text-sm">Resultado observado
                <Textarea name="observed" required minLength={3} maxLength={1500} />
              </label>
              <label className="grid gap-1 text-sm">Identificação da evidência
                <Input name="evidence" required minLength={3} maxLength={500}
                  placeholder="Arquivo no acervo privado ou identificador do registro" />
              </label>
              <label className="grid gap-1 text-sm">Situação
                <select name="status" required defaultValue="" className="rounded-md border bg-background p-2">
                  <option value="" disabled>Selecione o resultado do ensaio</option>
                  {Object.entries(STATUS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <Button type="submit">{save.isPending ? "Registrando…" : "Registrar resultado"}</Button>
            </fieldset>
            {save.isError && <p role="alert">{errMsg(save.error)}</p>}
            {save.isSuccess && <p role="status">Resultado registrado.</p>}
            {save.isSuccess && nextScenario && <Button variant="outline" type="button" onClick={() => chooseScenario(nextScenario.id)}>
              Próximo cenário · {nextScenario.title}
            </Button>}
          </form>}
        </section>
        <section aria-label="Histórico do cenário" className="min-w-0 space-y-3 rounded-lg border p-4">
          <h2 className="font-semibold">Histórico de {scenario.title}</h2>
          <p className="text-sm">Situação atual · {attempts.length ? STATUS[attempts[attempts.length - 1].status] : "Pendente"}</p>
          {attempts.slice().reverse().map(attempt => <article key={attempt.id} className="space-y-1 break-words rounded-md border p-3 text-sm">
            <p className="font-semibold">{STATUS[attempt.status]} · {fmtDateTime(attempt.recorded_at)}</p>
            <p>{attempt.equipment} · SO {attempt.operating_system ?? "não registrado"} · Versão {attempt.equipment_version ?? "não registrada"} · {attempt.operator}</p>
            {attempt.expected && <p>Esperado · {attempt.expected}</p>}
            <p className="whitespace-pre-wrap">{attempt.observed}</p>
            <p>Evidência · {attempt.evidence}</p>
          </article>)}
        </section>
      </div>
    </div>}
  </AppShell>;
}
