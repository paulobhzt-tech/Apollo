import { beforeEach, expect, it, vi } from "vitest";
const storage = new Map<string, string>();
const post = vi.fn();
const get = vi.fn();
const CONTEXT = { establishment_id: "restaurant-a", server_id: "server-a", operator_id: "cashier-a" };
const suffix = `:v3:${encodeURIComponent(JSON.stringify([CONTEXT.establishment_id, CONTEXT.server_id, CONTEXT.operator_id]))}`;
const QUEUE_KEY = `pdv_offline_queue${suffix}`;
const REJECTED_KEY = `pdv_offline_rejected${suffix}`;
const REVIEWED_KEY = `pdv_offline_reviewed${suffix}`;
vi.mock("./desktop", () => ({ deviceTag: () => "test", kv: { get: (k: string) => storage.get(k) ?? null, set: (k: string, v: string) => storage.set(k, v) } }));
vi.mock("./api", () => ({ apiGet: (...args: unknown[]) => get(...args), apiPost: (...args: unknown[]) => post(...args), ApiError: class extends Error { status: number; body: unknown; constructor(status = 503, body: unknown = null) { super("API"); this.status = status; this.body = body; } } }));
vi.mock("./queryClient", () => ({ queryClient: { invalidateQueries: vi.fn() } }));
beforeEach(async () => {
  vi.resetModules(); storage.clear(); post.mockReset(); get.mockReset(); get.mockResolvedValue(CONTEXT);
  vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal("navigator", { onLine: true });
  vi.useFakeTimers();
  const offline = await import("./offline");
  offline.setQueueContext(CONTEXT);
});
it("stops at a transient failure and preserves FIFO for the next sync", async () => {
  const offline = await import("./offline");
  for (const client_ref of ["sale-1", "sale-2"]) offline.enqueue({ payload: { client_ref } as never, total: 10, queued_at: "2026-11-10" });
  post.mockRejectedValueOnce(new Error("network"));
  expect(await offline.syncQueue()).toEqual({ synced: 0, failed: 0 });
  expect(post).toHaveBeenCalledTimes(1);
  expect(JSON.parse(storage.get(QUEUE_KEY)!).map((s: {payload: {client_ref: string}}) => s.payload.client_ref)).toEqual(["sale-1", "sale-2"]);
  post.mockResolvedValue({});
  expect(await offline.syncQueue({ force: true })).toEqual({ synced: 2, failed: 0 });
  expect(JSON.parse(storage.get(QUEUE_KEY)!)).toEqual([]);
});
it("does not enqueue the same reference twice", async () => {
  const offline = await import("./offline");
  const sale = { payload: { client_ref: "sale-1" } as never, total: 10, queued_at: "2026-11-10" };
  offline.enqueue(sale); offline.enqueue(sale);
  expect(JSON.parse(storage.get(QUEUE_KEY)!)).toHaveLength(1);
});

it("preserves corrupt storage instead of overwriting it", async () => {
  storage.set(QUEUE_KEY, "broken-json");
  const offline = await import("./offline");
  expect(() => offline.enqueue({ payload: { client_ref: "new-sale" } as never, total: 10, queued_at: "now" })).toThrow("Fila offline ilegível");
  await expect(offline.syncQueue()).rejects.toThrow("Fila offline ilegível");
  expect(storage.get(QUEUE_KEY)).toBe("broken-json");
  expect(post).not.toHaveBeenCalled();
});
it("retains authentication failures for retry after login", async () => {
  const offline = await import("./offline");
  const { ApiError } = await import("./api");
  offline.enqueue({ payload: { client_ref: "sale-1" } as never, total: 10, queued_at: "now" });
  post.mockRejectedValueOnce(new ApiError(401, null));
  await offline.syncQueue();
  expect(JSON.parse(storage.get(QUEUE_KEY)!)).toHaveLength(1);
  expect(storage.get(REJECTED_KEY)).toBeUndefined();
});
it("retains a business rejection for review before removing it from pending", async () => {
  const offline = await import("./offline");
  const { ApiError } = await import("./api");
  offline.enqueue({ payload: { client_ref: "sale-1" } as never, total: 10, queued_at: "now" });
  post.mockRejectedValueOnce(new ApiError(422, { detail: "Dados divergentes" }));
  expect(await offline.syncQueue()).toEqual({ synced: 0, failed: 1 });
  expect(JSON.parse(storage.get(REJECTED_KEY)!)[0].error).toBe("Dados divergentes");
  expect(JSON.parse(storage.get(QUEUE_KEY)!)).toEqual([]);
});
it("preserves a sale enqueued during an in-flight sync", async () => {
  const offline = await import("./offline");
  const sale = (client_ref: string) => ({ payload: { client_ref } as never, total: 10, queued_at: "now" });
  offline.enqueue(sale("sale-1"));
  post.mockImplementationOnce(async () => { offline.enqueue(sale("sale-2")); return {}; });
  await offline.syncQueue();
  expect(JSON.parse(storage.get(QUEUE_KEY)!)[0].payload.client_ref).toBe("sale-2");
});

it("backs off automatic retries but lets the operator retry immediately", async () => {
  const offline = await import("./offline");
  offline.enqueue({ payload: { client_ref: "sale-1" } as never, total: 10, queued_at: "now" });
  post.mockRejectedValueOnce(new Error("network"));
  await offline.syncQueue();
  const retained = JSON.parse(storage.get(QUEUE_KEY)!)[0];
  expect(retained.attempts).toBe(1);
  expect(new Date(retained.next_retry_at).getTime()).toBeGreaterThanOrEqual(Date.now() + 3900);
  expect(new Date(retained.next_retry_at).getTime()).toBeLessThanOrEqual(Date.now() + 6000);
  post.mockResolvedValue({});
  await offline.syncQueue();
  expect(post).toHaveBeenCalledTimes(1);
  await offline.syncQueue({ force: true });
  expect(post.mock.calls.map(([path]) => path)).toEqual(["/pdv/sale", "/smart-sync/receipts/sale", "/pdv/sale"]);
});
it("archives a reviewed rejection without erasing its original payload", async () => {
  const offline = await import("./offline");
  const sale = { payload: { client_ref: "sale-1", items: [{product_id: "p1"}] }, total: 10, queued_at: "now", rejected_at: "now", error: "Revisar" };
  storage.set(REJECTED_KEY, JSON.stringify([sale]));
  offline.dismissRejected("sale-1");
  expect(offline.reviewedSales()[0].payload).toEqual(sale.payload);
  expect(JSON.parse(storage.get(REJECTED_KEY)!)).toEqual([]);
});
it("does not remove a rejection when the archive is corrupt", async () => {
  const offline = await import("./offline");
  const sale = { payload: { client_ref: "sale-1" }, total: 10, queued_at: "now", rejected_at: "now", error: "Revisar" };
  storage.set(REJECTED_KEY, JSON.stringify([sale]));
  storage.set(REVIEWED_KEY, "corrupt");
  expect(() => offline.dismissRejected("sale-1")).toThrow("Fila offline ilegível");
  expect(JSON.parse(storage.get(REJECTED_KEY)!)).toHaveLength(1);
});

it("keeps rejected evidence if saving the retry fails", async () => {
  const offline = await import("./offline");
  const sale = { payload: { client_ref: "sale-1" }, total: 10, queued_at: "now", rejected_at: "now", error: "Revisar" };
  storage.set(REJECTED_KEY, JSON.stringify([sale]));
  const save = vi.spyOn(storage, "set").mockImplementation((key, value) => {
    if (key === QUEUE_KEY) throw new Error("disk full");
    return Map.prototype.set.call(storage, key, value);
  });
  try {
    expect(() => offline.retryRejected("sale-1")).toThrow("disk full");
    expect(JSON.parse(storage.get(REJECTED_KEY)!)).toEqual([sale]);
  } finally { save.mockRestore(); }
});

it("isolates every operator server and establishment and preserves legacy bytes", async () => {
  const offline = await import("./offline");
  storage.set("pdv_offline_queue", "[{\"payload\":{\"client_ref\":\"legacy-sale\"}}]");
  offline.enqueue({ payload: { client_ref: "sale-a" } as never, total: 10, queued_at: "now" });
  for (const context of [
    { ...CONTEXT, operator_id: "cashier-b" },
    { ...CONTEXT, server_id: "server-b" },
    { ...CONTEXT, establishment_id: "restaurant-b" },
  ]) {
    offline.setQueueContext(context);
    expect(await offline.syncQueue()).toEqual({ synced: 0, failed: 0 });
  }
  expect(post).not.toHaveBeenCalled();
  expect(storage.get("pdv_offline_queue")).toContain("legacy-sale");
  offline.setQueueContext(CONTEXT);
  post.mockResolvedValue({});
  expect(await offline.syncQueue()).toEqual({ synced: 1, failed: 0 });
  expect(post.mock.calls[0][1].client_ref).toBe("sale-a");
});
it("refuses replay when server authentication has changed", async () => {
  const offline = await import("./offline");
  offline.enqueue({ payload: { client_ref: "sale-a" } as never, total: 10, queued_at: "now" });
  get.mockResolvedValue({ ...CONTEXT, operator_id: "other" });
  await expect(offline.syncQueue()).rejects.toThrow("Sessão ou servidor mudou");
  expect(post).not.toHaveBeenCalled();
  expect(JSON.parse(storage.get(QUEUE_KEY)!)).toHaveLength(1);
});
it("finishes the original queue without touching the next operator after an in-flight switch", async () => {
  const offline = await import("./offline");
  for (const ref of ["sale-a", "sale-b"]) offline.enqueue({ payload: { client_ref: ref } as never, total: 10, queued_at: "now" });
  post.mockImplementationOnce(async () => { offline.setQueueContext({ ...CONTEXT, operator_id: "cashier-b" }); return {}; });
  expect(await offline.syncQueue()).toEqual({ synced: 1, failed: 0 });
  expect(post).toHaveBeenCalledTimes(1);
  expect(JSON.parse(storage.get(QUEUE_KEY)!)[0].payload.client_ref).toBe("sale-b");
});
it("cannot bind an existing foreign payload to the current queue", async () => {
  const offline = await import("./offline");
  expect(() => offline.enqueue({ payload: { client_ref: "foreign", sync_context: { ...CONTEXT, server_id: "other" } } as never, total: 10, queued_at: "now" })).toThrow("outra fila");
  offline.setQueueContext(null);
  expect(() => offline.enqueue({ payload: { client_ref: "unknown" } as never, total: 10, queued_at: "now" })).toThrow("Entre novamente");
});

it("does not acknowledge changed data under an already queued reference", async () => {
  const offline = await import("./offline");
  offline.enqueue({ payload: { client_ref: "sale-a", discount: 0 } as never, total: 10, queued_at: "now" });
  expect(() => offline.enqueue({ payload: { client_ref: "sale-a", discount: 1 } as never, total: 9, queued_at: "now" })).toThrow("dados diferentes");
  expect(JSON.parse(storage.get(QUEUE_KEY)!)[0].payload.discount).toBe(0);
});

it("previews legacy queues without changing bytes or sending any sale", async () => {
  const offline = await import("./offline");
  const pending = JSON.stringify([
    { payload: { client_ref: "legacy-a" }, total: 12.5 },
    { payload: { client_ref: "legacy-b" }, total: 7.5 },
  ]);
  const rejected = JSON.stringify([{ payload: { client_ref: "legacy-a" }, total: 12.5 }]);
  storage.set("pdv_offline_queue", pending);
  storage.set("pdv_offline_rejected", rejected);
  expect(offline.legacyQueuePreview()).toEqual({
    pending: 2, rejected: 1, invalid: false, duplicate_refs: 1, missing_refs: 0, total: 32.5,
  });
  expect(storage.get("pdv_offline_queue")).toBe(pending);
  expect(storage.get("pdv_offline_rejected")).toBe(rejected);
  expect(post).not.toHaveBeenCalled();
});

it("marks corrupt legacy storage as unsafe and does not overwrite it", async () => {
  const offline = await import("./offline");
  storage.set("pdv_offline_queue", "{bad-json");
  storage.set("pdv_offline_rejected", JSON.stringify([{ payload: {}, total: -1 }]));
  const before = new Map(storage);
  expect(offline.legacyQueuePreview()).toEqual({
    pending: 0, rejected: 1, invalid: true, duplicate_refs: 0, missing_refs: 1, total: 0,
  });
  expect(storage).toEqual(before);
  expect(post).not.toHaveBeenCalled();
});

it("does not mistake old records for sales in the authenticated queue", async () => {
  const offline = await import("./offline");
  storage.set("pdv_offline_queue", JSON.stringify([{ payload: { client_ref: "legacy-a" }, total: 20 }]));
  expect(offline.legacyQueuePreview().pending).toBe(1);
  expect(await offline.syncQueue({ force: true })).toEqual({ synced: 0, failed: 0 });
  expect(post).not.toHaveBeenCalled();
  expect(storage.get("pdv_offline_queue")).toContain("legacy-a");
});

it("starts replay after restart only when the original authenticated context returns", async () => {
  const previous = await import("./offline");
  previous.enqueue({ payload: { client_ref: "persisted-sale" } as never, total: 10, queued_at: "now" });
  vi.clearAllTimers();
  vi.resetModules();
  const restarted = await import("./offline");
  post.mockResolvedValue({});
  restarted.setQueueContext({ ...CONTEXT, operator_id: "other" });
  await vi.advanceTimersByTimeAsync(1);
  expect(post).not.toHaveBeenCalled();
  restarted.setQueueContext(CONTEXT);
  await vi.advanceTimersByTimeAsync(1);
  expect(post).toHaveBeenCalledOnce();
  expect(post.mock.calls[0][1].client_ref).toBe("persisted-sale");
  expect(JSON.parse(storage.get(QUEUE_KEY)!)).toEqual([]);
});


it("preserves electronic payments for review without replaying or blocking the next cash sale", async () => {
  const offline = await import("./offline");
  for (const [client_ref, method] of [["lost-pix", "pix"], ["valid-cash", "dinheiro"]]) {
    offline.enqueue({ payload: { client_ref, payments: [{ method, amount: 10 }] } as never, total: 10, queued_at: "2026-11-10" });
  }
  expect(await offline.syncQueue()).toEqual({ synced: 1, failed: 1 });
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith("/pdv/sale", expect.objectContaining({ client_ref: "valid-cash" }), expect.any(AbortSignal));
  expect(JSON.parse(storage.get(REJECTED_KEY)!)).toEqual([expect.objectContaining({ payload: expect.objectContaining({ client_ref: "lost-pix" }) })]);
  expect(() => offline.retryRejected("lost-pix")).toThrow("Confirme o recebimento");
});


it.each(["/tables/1/transfer", "/tables/1/cancel", "/tables/1/pay", "/tables/1/partial-bill/pay", "/cash/close"])(
  "blocks %s offline and requires a fresh action after reconnection",
  async (path) => {
    const { onlineOperation, onlineMutation } = await import("./offline");
    vi.stubGlobal("navigator", { onLine: false });
    const send = () => post(path, {});
    expect(onlineMutation).toEqual({ networkMode: "always", retry: false });
    await expect(onlineOperation(send)).rejects.toMatchObject({ body: { detail: expect.stringContaining("Nenhuma solicitação foi enviada") } });
    vi.stubGlobal("navigator", { onLine: true });
    await vi.advanceTimersByTimeAsync(60000);
    expect(post).not.toHaveBeenCalled();
    await onlineOperation(send);
    expect(post).toHaveBeenCalledTimes(1);
  },
);

it("reports an uncertain server response without retrying", async () => {
  const { onlineOperation } = await import("./offline");
  post.mockRejectedValue(new TypeError("connection closed"));
  await expect(onlineOperation(() => post("/cash/close"))).rejects.toMatchObject({
    body: { detail: expect.stringContaining("confira o estado no servidor") },
  });
  await vi.advanceTimersByTimeAsync(60000);
  expect(post).toHaveBeenCalledTimes(1);
});


it("clears an uncertain sale only after the original receipt is confirmed", async () => {
  const offline = await import("./offline");
  offline.enqueue({ payload: { client_ref: "known-receipt" } as never, total: 10, queued_at: "now" }, true);
  post.mockResolvedValueOnce({ state: "confirmed" });
  const result = await offline.syncQueue();
  expect(post.mock.calls.map(([path]) => path)).toEqual(["/smart-sync/receipts/sale"]);
  expect(result.synced).toBe(1);
  expect(JSON.parse(storage.get(QUEUE_KEY)!)).toEqual([]);
});

it("resumes pending sales when the operator disables manual offline mode", async () => {
  const offline = await import("./offline");
  offline.setForcedOffline(true);
  offline.enqueue({ payload: { client_ref: "restore-online" } as never, total: 10, queued_at: "now" });
  post.mockResolvedValue({});
  expect(post).not.toHaveBeenCalled();

  offline.setForcedOffline(false);
  await vi.advanceTimersByTimeAsync(1);

  expect(post).toHaveBeenCalledTimes(1);
  expect(JSON.parse(storage.get(QUEUE_KEY)!)).toEqual([]);
});

it("checks the original receipt when a pending sale returns after a long outage", async () => {
  const offline = await import("./offline");
  offline.enqueue({
    payload: { client_ref: "outage-sale" } as never,
    total: 10,
    queued_at: "now",
    attempts: 18,
    confirmation_unknown: true,
    next_retry_at: new Date(Date.now() + 300_000).toISOString(),
  });
  post.mockResolvedValue({ state: "confirmed" });

  expect(await offline.syncQueue()).toEqual({ synced: 0, failed: 0 });
  expect(post).not.toHaveBeenCalled();
  vi.setSystemTime(Date.now() + 300_001);

  expect(await offline.syncQueue()).toEqual({ synced: 1, failed: 0 });
  expect(post.mock.calls.map(([path]) => path)).toEqual(["/smart-sync/receipts/sale"]);
  expect(JSON.parse(storage.get(QUEUE_KEY)!)).toEqual([]);
});
