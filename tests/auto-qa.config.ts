import { defineConfig } from "@playwright/test";
import path from "node:path";

const endpoint = new URL(process.env.APOLLO_QA_ENDPOINT ?? "http://invalid.invalid");
if (endpoint.protocol !== "http:" || endpoint.hostname !== "127.0.0.1" || !endpoint.port) {
  throw new Error("APOLLO AUTO QA aceita somente o servidor descartável em loopback.");
}
const browser = process.env.APOLLO_QA_BROWSER ?? "chromium";
if (browser !== "chromium" && browser !== "firefox" && browser !== "webkit") {
  throw new Error("Motor de navegador não suportado.");
}
const output = process.env.APOLLO_QA_OUTPUT!;
export default defineConfig({
  testDir: "./e2e",
  testMatch: /(?:auto-qa|p6421-payment-precision|p6422-purchase-conversion|p6424-reference-workflows|p6426-bill-settlement|p6431-sales-history)\.spec\.ts$/,
  outputDir: path.join(output, "artefatos"),
  workers: 1,
  timeout: 180_000,
  reporter: [
    ["list"],
    ["json", { outputFile: path.join(output, "playwright.json") }],
    ["html", { outputFolder: path.join(output, "html"), open: "never" }],
  ],
  use: {
    baseURL: endpoint.origin,
    browserName: browser,
    // Keep HTTP fault injection observable by Playwright across browser engines.
    // PWA/service-worker behavior is validated separately, not in this network-mocking suite.
    serviceWorkers: "block",
    channel: process.env.APOLLO_QA_CHANNEL || undefined,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
