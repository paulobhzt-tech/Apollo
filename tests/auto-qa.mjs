import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const tests = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(tests);
const run = randomBytes(5).toString("hex");
const network = "apollo-autoqa-" + run;
const db = network + "-db";
const app = network + "-app";
const drillDb = network + "-restaurant-db";
const drillNetwork = network + "-restaurant";
const output = path.join(tests, "test-results", network);
const code = process.env.APOLLO_QA_SHA ?? "61d755520fcd09e9ce177616f92e848ccd0dc0fd";
if (!/^[0-9a-f]{40}$/.test(code)) throw new Error("APOLLO_QA_SHA deve ser um SHA completo.");
const image = process.env.APOLLO_QA_IMAGE ?? "apollo-p63-candidata:" + code;
const mongoImage = process.env.APOLLO_QA_MONGO ?? "mongo:7.0.16";
const env = {
  ...process.env, APOLLO_QA_OUTPUT: output,
};
const stages = [];
const backendStats = {};
let createdNetwork = false;
let createdDb = false;
let createdApp = false;
let createdDrillDb = false;
let createdDrillNetwork = false;
let restaurant;
let browserStats;
let controlStats;
mkdirSync(output, { recursive: true });

function invoke(bin, args, options = {}) {
  const result = spawnSync(bin, args, { cwd: root, env, encoding: "utf8",
    timeout: options.timeout ?? 120_000, stdio: options.stdio ?? "pipe" });
  if (result.error || result.status !== 0) {
    if (!options.quiet && result.stderr) process.stderr.write(result.stderr);
    throw new Error(`${options.label ?? bin}: ${result.error?.message ?? ("saída " + result.status)}`);
  }
  return result.stdout?.trim() ?? "";
}
const docker = (args, options) => invoke("docker", args, options);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(predicate, label) {
  for (let i = 0; i < 36; i++) {
    if (await predicate()) return;
    await delay(1000);
  }
  throw new Error(label);
}
function stage(name, test) {
  return Promise.resolve().then(test).then(
    () => { stages.push({ name, status: "passed" }); },
    error => { stages.push({ name, status: "failed", detail: error.message }); },
  );
}

function runBackend(group, name, files, databasePrefix, flags = []) {
  const options = [...(databasePrefix ? ["DB_NAME=" + databasePrefix + run] : []), ...flags]
    .flatMap(value => ["-e", value]);
  const xml = "/tmp/qa-" + group + ".xml";
  return stage(name, () => {
    try {
      docker(["exec", ...options, app, "python", "-m", "pytest", "-q", "-ra", "-n", "0",
        "--junitxml=" + xml, ...files.map(file => "/app/backend/tests/test_" + file + ".py"),
      ], { stdio: "inherit", timeout: 180_000, label: name });
    } finally {
      try {
        const summary = docker(["exec", app, "python", "-c",
          "import json, sys, xml.etree.ElementTree as ET; "
          + "suite = ET.parse(sys.argv[1]).getroot().find('testsuite'); "
          + "print(json.dumps({key: int(suite.attrib[key]) for key in ('tests', 'failures', 'errors', 'skipped')}))",
          xml], { quiet: true });
        backendStats[group] = JSON.parse(summary);
      } catch { /* A terminated pytest run may have no result file. */ }
    }
  });
}

function verifyDrillManifest(directory) {
  const manifest = readFileSync(path.join(directory, "SHA256SUMS.txt"), "utf8").trim();
  for (const line of manifest.split("\n")) {
    const entry = /^([a-f0-9]{64})  ([\w./-]+)$/.exec(line);
    if (!entry || entry[2].startsWith("/") || entry[2].split("/").includes("..")) {
      throw new Error("Entrada inválida no manifesto do restaurante.");
    }
    const actual = createHash("sha256").update(readFileSync(path.join(directory, entry[2]))).digest("hex");
    if (actual !== entry[1]) throw new Error("Arquivo divergente no manifesto do restaurante.");
  }
}

try {
  await stage("Infraestrutura descartável e identidade do pacote", async () => {
    docker(["image", "inspect", image]);
    docker(["image", "inspect", mongoImage]);
    docker(["network", "create", network]); createdNetwork = true;
    docker(["run", "-d", "--pull", "never", "--name", db, "--network", network,
      "--memory", "768m", "--cpus", "1", mongoImage, "--replSet", "qa", "--bind_ip_all"]);
    createdDb = true;
    const command = statement => ["exec", db, "mongosh", "--quiet", "--eval", statement];
    await waitFor(() => {
      try { docker(command("db.adminCommand({ping:1})"), { quiet: true, timeout: 3000 }); return true; }
      catch { return false; }
    }, "MongoDB fictício não respondeu.");
    docker(command(`rs.initiate({_id:"qa",members:[{_id:0,host:"${db}:27017"}]})`));
    await waitFor(() => {
      try { return docker(command("db.hello().isWritablePrimary"), { quiet: true, timeout: 3000 }) === "true"; }
      catch { return false; }
    }, "MongoDB fictício não ficou primário.");
    const fixture = ["--network", network, "-e", `MONGO_URL=mongodb://${db}:27017/?replicaSet=qa`,
      "-e", `DB_NAME=apollo_p40_browser_qa_${run}`];
    docker(["run", "--rm", "--pull", "never", ...fixture, "--entrypoint", "python", image, "p40_seed_ci.py"]);
    docker(["run", "-d", "--pull", "never", "--name", app, ...fixture, "-p", "127.0.0.1::10000", "--memory", "768m",
      "-e", "COOKIE_SECURE=false", "-e", "APOLLO_MFA_KEY=" + randomBytes(32).toString("base64").replaceAll("+","-").replaceAll("/","_"),
      "-e", "JWT_SECRET=" + randomBytes(32).toString("hex"), image]);
    createdApp = true;
    const binding = docker(["port", app, "10000/tcp"]);
    if (!/^127\.0\.0\.1:\d+$/.test(binding)) throw new Error("A porta de QA precisa estar em loopback.");
    env.APOLLO_QA_ENDPOINT = "http://" + binding;
    env.APOLLO_E2E_BASE_URL = env.APOLLO_QA_ENDPOINT;
    env.APOLLO_QA_FIXTURE_CONTAINER = app;
    delete env.APOLLO_P647_SIDE;
    delete env.APOLLO_P6422_BASELINE;
    await waitFor(async () => {
      try {
        const res = await fetch(env.APOLLO_QA_ENDPOINT + "/api/health/ready", { signal: AbortSignal.timeout(2000) });
        return res.ok && (await res.json()).status === "ready";
      } catch { return false; }
    }, "API descartável não ficou pronta.");
    const res = await fetch(env.APOLLO_QA_ENDPOINT + "/build-integrity.json");
    if (!res.ok || (await res.json()).commit !== code) throw new Error("SHA servido diverge do esperado.");
  });
  if (stages[0]?.status === "passed") {
    if (process.env.APOLLO_QA_APACHE === "1" && (env.APOLLO_QA_BROWSER ?? "chromium") === "chromium") {
      await stage("Apache: identidade OCI/Web, PWA e prontidão da API real", () => {
        env.APOLLO_TEST_BACKEND_ORIGIN = env.APOLLO_QA_ENDPOINT;
        env.APOLLO_TEST_BUILD = path.join(output, "web-apache");
        try {
          docker(["cp", app + ":/app/web", env.APOLLO_TEST_BUILD]);
          invoke("bash", ["deploy/vps/test-apache-web.sh"], { stdio: "inherit", timeout: 180_000, label: "Regressão Apache" });
        } finally {
          delete env.APOLLO_TEST_BACKEND_ORIGIN;
          delete env.APOLLO_TEST_BUILD;
        }
      });
    }
    await stage("Playwright: navegação, MFA, responsividade e mensagem 403", () => invoke(process.execPath,
      [path.join(tests, "node_modules/@playwright/test/cli.js"), "test", "--config", path.join(tests, "auto-qa.config.ts")],
      { stdio: "inherit", timeout: 300_000, label: "Playwright" }));
    try { browserStats = JSON.parse(readFileSync(path.join(output, "playwright.json"), "utf8")).stats; }
    catch { /* The failing stage already reports missing browser results. */ }
    await stage("Preparação dos testes de backend", () => {
      docker(["cp", path.join(root, "backend", "tests"), app + ":/app/backend/tests"]);
    });
    if (stages.at(-1).status === "passed") {
      await runBackend("regressao", "Backend: autorização, finanças, estoque e integridade", [
        "auth_security", "bootstrap_security", "csrf_origin", "bill_allocation", "offline_replay",
        "inventory_concurrency", "ingredient_edit_concurrency", "counter_payment_unit", "fiado_receipts",
        "finance_bill_atomic", "financial_cashflow", "lot_inventory", "stock_replenishment",
        "inventory_forecast", "inventory_recovery", "purchase_reference_required", "operational_audit",
        "sync_identity", "backup_health", "serverbackup_integrity", "api_health", "security_headers",
      ]);
      await runBackend("pagamentos", "Integração: pagamentos parciais e concorrência", [
        "partial_payment_integration", "table_merge_integration",
      ], "apollo_partial_ci_", ["APOLLO_CASH_MODE=shared"]);
      await runBackend("operacao", "Integração: Access, KDS, MFA, Smart Sync e impressão", [
        "admin_mfa_integration", "admin_access_integration", "work_access_integration", "smart_sync_integration",
        "kds_workflow", "print_queue_integration", "print_agents", "print_consolidation",
      ], "apollo_restore_test_qa_");
      await runBackend("restauracao", "Integração: restauração em um banco inicialmente vazio", [
        "restore_disposable_integration",
      ], "apollo_restore_test_empty_", ["APOLLO_ALLOW_DISPOSABLE_RESTORE=1"]);
    }
    await stage("Restaurante: dois caixas, três garçons, KDS, reenvios e restauração", async () => {
      const evidence = path.join(output, "restaurante");
      mkdirSync(evidence);
      docker(["network", "create", "--internal", drillNetwork]); createdDrillNetwork = true;
      docker(["run", "-d", "--pull", "never", "--name", drillDb, "--network", drillNetwork,
        "--ulimit", "nofile=16384:16384", "--memory", "768m", mongoImage,
        "mongod", "--bind_ip", "127.0.0.1", "--replSet", "apollo"]);
      createdDrillDb = true;
      await waitFor(() => {
        try {
          docker(["exec", drillDb, "mongosh", "--quiet", "--eval", "quit(db.adminCommand({ping:1}).ok ? 0 : 1)"],
            { quiet: true, timeout: 3000 });
          return true;
        } catch { return false; }
      }, "MongoDB do restaurante não respondeu.");
      docker(["exec", drillDb, "mongosh", "--quiet", "--eval",
        'quit(rs.initiate({_id:"apollo",members:[{_id:0,host:"127.0.0.1:27017"}]}).ok ? 0 : 1)']);
      docker(["run", "--rm", "--init", "--pull", "never", "--network", "container:" + drillDb,
        "--mount", "type=bind,source=" + root + ",destination=/scenario,readonly",
        "--mount", "type=bind,source=" + evidence + ",destination=/evidence",
        "--entrypoint", "python", image, "/scenario/tools/p6431-endurance.py",
        "--sha", code, "--output", "/evidence/result", "--smoke",
      ], { stdio: "inherit", timeout: 300_000, label: "Ensaio do restaurante" });
      const resultPath = path.join(evidence, "result");
      verifyDrillManifest(resultPath);
      const result = JSON.parse(readFileSync(path.join(resultPath, "result.json"), "utf8"));
      if (result.sha !== code || result.status !== "smoke_passed" || result.completed_cycles !== 1) {
        throw new Error("O ensaio do restaurante não comprova um ciclo para o SHA solicitado.");
      }
      const log = readFileSync(path.join(resultPath, "cycle-0001", "restaurant.log"), "utf8");
      const { cash_difference_brl, paid_orders, kds_tickets, spooler_acceptances,
        stock_deductions_per_ingredient, backend_restarted } = JSON.parse(log.trim().split("\n").at(-1));
      restaurant = { cash_difference_brl, paid_orders, kds_tickets, spooler_acceptances,
        stock_deductions_per_ingredient, backend_restarted };
    });
  }
  await stage("Desktop: fila, persistência e impressão virtual", () => invoke(process.execPath, [
    "--test", "desktop/thermal-print.test.js", "desktop/scripts/durable-store.test.js",
    "desktop/scripts/server-connection.test.js", "desktop/scripts/exit-queue.test.js",
  ], { stdio: "inherit", label: "Desktop" }));
} finally {
  for (const [enabled, args, label] of [
    [createdApp, ["rm", "-fv", app], "Limpeza da aplicação descartável"],
    [createdDb, ["rm", "-fv", db], "Limpeza do banco descartável"],
    [createdNetwork, ["network", "rm", network], "Limpeza da rede descartável"],
    [createdDrillDb, ["rm", "-fv", drillDb], "Limpeza do banco do restaurante"],
    [createdDrillNetwork, ["network", "rm", drillNetwork], "Limpeza da rede do restaurante"],
  ]) {
    if (enabled) {
      try { docker(args); }
      catch (error) { stages.push({ name: label, status: "failed", detail: error.message }); }
    }
  }
  try {
    const inventory = JSON.parse(readFileSync(path.join(output, "controles.json"), "utf8"));
    controlStats = { routesDeclared: inventory.routesDeclared.length,
      routesCatalogued: inventory.catalog.length, instances: inventory.totalControls };
  } catch { /* A browser failure can prevent inventory creation. */ }
  const passed = stages.every(item => item.status === "passed");
  const report = { sha: code, run, browser: process.env.APOLLO_QA_BROWSER ?? "chromium", passed, stages, browserStats, backendStats, controlStats, restaurant };
  writeFileSync(path.join(output, "resultado.json"), JSON.stringify(report, null, 2) + "\n");
  writeFileSync(path.join(output, "resultado.md"), [
    "# APOLLO QA REPORT", "", `SHA: ${code}`, "",
    ...stages.map(({ name, status, detail }) => `- ${name}: ${status}${detail ? " — " + detail : ""}`),
    "", "O relatório de navegador e as evidências locais estão nesta pasta.",
  ].join("\n") + "\n");
  const escape = value => String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
  const rows = stages.map(({ name, status, detail }) =>
    "<tr><th scope=row>" + escape(name) + "</th><td>" + escape(status) + "</td><td>" + escape(detail ?? "") + "</td></tr>");
  const summary = Object.entries(backendStats).map(([group, stats]) =>
    `<li>${escape(group)} — ${stats.tests} testes, ${stats.failures + stats.errors} falhas, ${stats.skipped} ignorados</li>`);
  const browserSummary = browserStats
    ? `<p>${browserStats.expected} aprovados, ${browserStats.unexpected} reprovados, ${browserStats.skipped} ignorados, ${browserStats.flaky} intermitentes</p><p><a href="html/index.html">Relatório Playwright local</a></p>`
    : "<p>Sem resultado Playwright.</p>";
  writeFileSync(path.join(output, "index.html"), [
    '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>APOLLO QA REPORT</title>',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<style>body{font:1rem system-ui;margin:2rem auto;padding:0 1rem;max-width:64rem}table{border-collapse:collapse}th,td{padding:.5rem;text-align:left;border-bottom:1px solid #aaa}code{overflow-wrap:anywhere}</style>',
    '<h1>APOLLO QA REPORT</h1>',
    `<p>SHA <code>${code}</code></p><p>${passed ? "Suíte aprovada em laboratório" : "Suíte reprovada ou bloqueada"}</p>`,
    "<h2>Etapas</h2><table><thead><tr><th>Etapa</th><th>Resultado</th><th>Detalhes</th></tr></thead><tbody>",
    ...rows, "</tbody></table>",
    "<h2>Navegador</h2>", browserSummary,
    "<h2>Backend</h2><ul>", ...summary, "</ul>",
    ...(restaurant ? ["<h2>Restaurante fictício</h2>",
      `<p>${escape(restaurant.paid_orders)} pedidos pagos. Diferenças por caixa em reais: ${escape(restaurant.cash_difference_brl.join(", "))}.</p>`] : []),
    '<p><a href="resultado.json">Resultado JSON</a> · <a href="resultado.md">Resumo Markdown</a> · <a href="SHA256SUMS.txt">Manifesto SHA-256</a></p></html>',
  ].join("\n") + "\n");
  const manifest = ["resultado.json", "resultado.md", "index.html", ...(controlStats ? ["controles.json"] : [])].map(file =>
    createHash("sha256").update(readFileSync(path.join(output, file))).digest("hex") + "  " + file);
  writeFileSync(path.join(output, "SHA256SUMS.txt"), manifest.join("\n") + "\n");
  console.log(JSON.stringify(report));
  console.log(output);
  process.exitCode = passed ? 0 : 1;
}
