import { ApiError, apiPost } from "./api";

export async function hasVerifiedReceipt(path: string, payload: unknown, signal?: AbortSignal) {
  try {
    const receipt = await apiPost<{ state: "absent" | "confirmed" }>(`/smart-sync/receipts/${path}`, payload, signal);
    return receipt.state === "confirmed";
  } catch (error) {
    // Pre-Smart Sync servers rely on the original idempotent command.
    if (error instanceof ApiError && error.status === 404) return false;
    throw error;
  }
}
