// Copiado para tests/ no runner de laboratório.
import base from "./auto-qa.config";
export default {
  ...base,
  testMatch: /(?:p6422-critical-geometry|p6423-ribbon|p6424-auto-fit|p6429-counter-workspace|p6430-table-workspace|p6432-workspace-focus|p6433-lite|p6438-backup-notice|p64-smart-sync|p64-operation-receipts|p64-print-agent|p64-admin-mfa)\.spec\.ts$/,
};
