export type LoginKey = "anthropic-api" | "codexbarCredits";

// Actionable and fixed: never includes CLI output, account names or cookies.
export const LOGIN_ACTION: Record<LoginKey, string> = {
  "anthropic-api": "CodexBar's Claude Console web login is missing or expired. Sign in to the Claude Console in the browser CodexBar reads cookies from (or re-authenticate in CodexBar settings), then rerun quota_status with refresh=true.",
  codexbarCredits: "CodexBar's Codex OAuth credentials are missing or expired. Run `codex login` in a terminal (same Codex home CodexBar reads), then rerun quota_status with refresh=true.",
};

type Notifier = { hasUI?: boolean; ui?: { notify(message: string, type?: "info" | "warning" | "error"): void } };

// One warning per login-loss episode; a fresh success re-arms it. Only delivered notices count as notified.
export function createLoginNotifier() {
  const notified = new Set<LoginKey>();
  return (ctx: Notifier, key: LoginKey, observation: { status: string; reason: string }) => {
    if (observation.status === "fresh") notified.delete(key);
    if (observation.reason !== "auth-expired" || notified.has(key) || !ctx.hasUI || !ctx.ui) return;
    try {
      ctx.ui.notify(`Quota: ${LOGIN_ACTION[key]}`, "warning");
      notified.add(key);
    } catch {
      // A UI failure must never fail the quota result.
    }
  };
}
