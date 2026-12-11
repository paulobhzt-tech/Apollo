import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const tests = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(tests);
const run = randomBytes(5).toString("hex");
const network = "apollo-autoqa-" + run;
const db = network + "-db";
const app = network + "-app";
const output = path.join(tests, "test-results", network);
const code = process.env.APOLLO_QA_SHA ?? "61d755520fcd09e9ce177616f92e848ccd0dc0fd";
if (!/^[0-9a-f]{40}$/.test(code)) throw new Error("APOLLO_QA_SHA deve ser um SHA completo.");
const image = process.env.APOLLO_QA_IMAGE ?? "apollo-p63-candidata:" + code;
const mongoImage = process.env.APOLLO_QA_MONGO ?? "mongo:7.0.16";
const env = {
  ...process.env, APOLLO_QA_OUTPUT: output,
};
const stages = [];
let createdNetwork = false;
let createdDb = false;
let createdApp = false;
let browserStats;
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
    await stage("Playwright: navegação, MFA, responsividade e mensagem 403", () => invoke(process.execPath,
      [path.join(tests, "node_modules/@playwright/test/cli.js"), "test", "--config", path.join(tests, "auto-qa.config.ts")],
      { stdio: "inherit", timeout: 300_000, label: "Playwright" }));
    try { browserStats = JSON.parse(readFileSync(path.join(output, "playwright.json"), "utf8")).stats; }
    catch { /* The failing stage already reports missing browser results. */ }
    await stage("Backend: autorização, pagamentos, reenvio e estoque", () => {
      docker(["cp", path.join(root, "backend", "tests"), app + ":/app/qa-tests"]);
      docker(["exec", app, "python", "-m", "pytest", "-q", "-n", "0",
        ...["auth_security", "csrf_origin", "bill_allocation", "offline_replay", "inventory_concurrency",
          "kds_workflow"].map(name => "/app/qa-tests/test_" + name + ".py"),
      ], { stdio: "inherit", timeout: 180_000, label: "Backend" });
    });
    await stage("Integração: transações, pagamentos parciais e concorrência", () => docker([
      "exec", "-e", "DB_NAME=apollo_partial_ci_" + run, "-e", "APOLLO_CASH_MODE=shared", app,
      "python", "-m", "pytest", "-q", "-n", "0",
      "/app/qa-tests/test_partial_payment_integration.py", "/app/qa-tests/test_table_merge_integration.py",
    ], { stdio: "inherit", timeout: 180_000, label: "Integração financeira" }));
    await stage("Integração: MFA, Smart Sync e protocolo de impressão", () => docker([
      "exec", "-e", "DB_NAME=apollo_restore_test_qa_" + run, app,
      "python", "-m", "pytest", "-q", "-n", "0",
      "/app/qa-tests/test_admin_mfa_integration.py", "/app/qa-tests/test_smart_sync_integration.py",
      "/app/qa-tests/test_print_queue_integration.py",
    ], { stdio: "inherit", timeout: 180_000, label: "Integração operacional" }));
    await stage("Integração: restauração em um banco inicialmente vazio", () => docker([
      "exec", "-e", "DB_NAME=apollo_restore_test_empty_" + run, "-e", "APOLLO_ALLOW_DISPOSABLE_RESTORE=1", app,
      "python", "-m", "pytest", "-q", "-n", "0", "/app/qa-tests/test_restore_disposable_integration.py",
    ], { stdio: "inherit", timeout: 180_000, label: "Restauração isolada" }));
    await stage("Desktop: fila, persistência e impressão virtual", () => invoke(process.execPath, [
      "--test", "desktop/thermal-print.test.js", "desktop/scripts/durable-store.test.js",
      "desktop/scripts/server-connection.test.js", "desktop/scripts/exit-queue.test.js",
    ], { stdio: "inherit", label: "Desktop" }));
  }
} finally {
  for (const [enabled, args, label] of [
    [createdApp, ["rm", "-fv", app], "Limpeza da aplicação descartável"],
    [createdDb, ["rm", "-fv", db], "Limpeza do banco descartável"],
    [createdNetwork, ["network", "rm", network], "Limpeza da rede descartável"],
  ]) {
    if (enabled) {
      try { docker(args); }
      catch (error) { stages.push({ name: label, status: "failed", detail: error.message }); }
    }
  }
  const passed = stages.every(item => item.status === "passed");
  const report = { sha: code, run, passed, stages, browserStats };
  writeFileSync(path.join(output, "resultado.json"), JSON.stringify(report, null, 2) + "\n");
  writeFileSync(path.join(output, "resultado.md"), [
    "# APOLLO QA REPORT", "", `SHA: ${code}`, "",
    ...stages.map(({ name, status, detail }) => `- ${name}: ${status}${detail ? " — " + detail : ""}`),
    "", "O relatório de navegador e as evidências locais estão nesta pasta.",
  ].join("\n") + "\n");
  console.log(output);
  process.exitCode = passed ? 0 : 1;
}
