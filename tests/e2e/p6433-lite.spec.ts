import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { signInFixture } from "./fictitious-mfa";

const base = process.env.APOLLO_E2E_BASE_URL || "https://127.0.0.1:8001";

test("measures a cashier journey in a resource-limited browser", async ({ page, context }, info) => {
  test.setTimeout(180_000);
  const side = process.env.APOLLO_P647_SIDE;
  const before = side === "p6432";
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  const cg = readFileSync("/proc/self/cgroup", "utf8").match(/^0::(.*)$/m)?.[1] ?? "";
  const control = (name: string) => {
    try { return readFileSync("/sys/fs/cgroup" + cg + "/" + name, "utf8").trim(); }
    catch { return null; }
  };
  const initialCpu = control("cpu.stat");
  const durations: Record<string, number> = {};
  const measure = async (name: string, run: () => Promise<void>) => {
    const start = performance.now();
    await run();
    durations[name] = Math.round(performance.now() - start);
  };
  if (!before) {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "deviceMemory", { configurable: true, value: 4 });
    });
  }
  await measure("loginVisible", async () => {
    await page.goto(base + "/login");
    await expect(page.getByLabel("Usuário", { exact: true })).toBeVisible();
  });
  const initialJs = await page.evaluate(() => window.performance.getEntriesByType("resource")
    .filter(entry => new URL(entry.name).pathname.endsWith(".js"))
    .map(entry => ({ path: new URL(entry.name).pathname, bytes: (entry as PerformanceResourceTiming).encodedBodySize })));
  if (!before) {
    await expect(page.locator("html")).toHaveAttribute("data-apollo-performance", "lite");
    await expect(page.locator("html")).toHaveAttribute("data-apollo-low-effects", "true");
    expect(initialJs.some(asset => /\/(Mesas|Financeiro|Kds|Pdv)-/.test(asset.path))).toBe(false);
  }
  await signInFixture(page, "p40caixa1");
  await expect(page.getByTestId("apollo-ribbon")).toBeVisible();
  if (!before) {
    await page.getByTestId("display-controls-trigger").click();
    const profile = page.getByLabel("Perfil de desempenho");
    await profile.selectOption("standard");
    await expect(page.locator("html")).toHaveAttribute("data-apollo-performance", "standard");
    await profile.selectOption("lite");
    await expect(page.locator("html")).toHaveAttribute("data-apollo-performance", "lite");
  }
  await measure("pdvVisible", async () => {
    await page.goto(base + "/pdv");
    await expect(page.getByTestId("product-card-p40product")).toBeVisible();
  });
  const search = page.getByTestId("product-search-input");
  await measure("productSearch", async () => {
    await search.fill("Espetinho P40");
    await expect(page.getByTestId("product-card-p40product")).toBeVisible();
  });
  await measure("addItem", async () => {
    await page.getByTestId("product-card-p40product").click();
    await expect(page.getByTestId("cart-line-0")).toBeVisible();
  });
  await measure("paymentVisible", async () => {
    await page.keyboard.press("F2");
    await expect(page.getByTestId("payment-dialog")).toBeVisible();
  });
  await page.screenshot({ path: info.outputPath("pagamento-terminal.png") });
  await measure("tablesVisible", async () => {
    await page.goto(base + "/mesas");
    await expect(page.getByTestId("table-card-401")).toBeVisible();
  });
  const refresh = () => page.waitForResponse(response => new URL(response.url()).pathname === "/api/tables" &&
    response.request().method() === "GET" && response.ok());
  await measure("tablesManualRefresh", async () => {
    const request = refresh();
    await page.getByTestId("refresh-tables").click();
    await request;
  });
  for (let round = 0; round < 3; round++) await refresh();
  await expect(page.getByTestId("table-card-401")).toBeVisible();
  await page.screenshot({ path: info.outputPath("mesas-terminal.png") });
  const result = {
    side, cpuThrottling: 4, advertisedDeviceMemoryGiB: before ? null : 4,
    cgroupMemoryMaxBytes: control("memory.max"), cgroupMemoryPeakBytes: control("memory.peak"),
    cgroupCpuStart: initialCpu, cgroupCpuEnd: control("cpu.stat"),
    initialJs, initialJsBytes: initialJs.reduce((sum, asset) => sum + asset.bytes, 0),
    timingsMs: durations, automaticTablePollsObserved: 3,
    rendererMetrics: (await cdp.send("Performance.getMetrics")).metrics,
  };
  console.log("APOLLO_LITE_METRICS " + JSON.stringify(result));
  await info.attach("apollo-lite-metrics", { body: JSON.stringify(result, null, 2), contentType: "application/json" });
});
