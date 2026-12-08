import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";

type CloudRun = {
  status: "running" | "verified" | "failed";
  at: string;
  name?: string;
  size_bytes?: number;
  sha256?: string;
};

type CloudBackupStatus = {
  configured: boolean;
  manual_enabled: boolean;
  destination: string;
  status: "unconfigured" | "waiting" | "running" | "verified" | "failed" | "overdue" | "unavailable";
  latest: CloudRun | null;
  history: CloudRun[];
  next_scheduled_at: string | null;
  last_restore: { at: string; name: string; duration_seconds: number; sha256: string } | null;
};

export function useCloudBackupStatus(enabled = true) {
  return useQuery({
    queryKey: ["cloud-backup-status"],
    queryFn: () => apiGet<CloudBackupStatus>("/backups/cloud"),
    enabled,
    refetchInterval: 15_000,
    staleTime: 10_000,
  });
}
