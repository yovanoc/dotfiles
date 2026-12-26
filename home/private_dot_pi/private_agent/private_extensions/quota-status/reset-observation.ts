import type { SessionEntry } from "@earendil-works/pi-coding-agent";
import type { Observation, Window } from "./quota.ts";
import type { ResetSignal } from "./reset-signals.ts";

export const RESET_ENTRY = "codex-reset-observation";
export type CodexReset = ResetSignal & { eligible: boolean };
const WEEK_MINUTES = 7 * 24 * 60;
const DAY_MS = 24 * 60 * 60_000;

function observedWindowChange(entries: SessionEntry[], postId: string, weeklyResetAtMs: number): boolean {
  // Quota is external to the conversation: switching branches doesn't undo an observed window change.
  return entries.some((entry) => {
    if (entry.type !== "custom" || entry.customType !== RESET_ENTRY) return false;
    const data: unknown = entry.data;
    return !!data && typeof data === "object" && "postId" in data && data.postId === postId
      && "weeklyResetAtMs" in data && typeof data.weeklyResetAtMs === "number" && data.weeklyResetAtMs !== weeklyResetAtMs;
  });
}

export function publishReset(signal: ResetSignal, openai: Observation | undefined, entries: SessionEntry[], now: number) {
  const { status, checkedAt, deadlineMs, postId } = signal;
  const codexReset: CodexReset = { ...signal, eligible: false };
  const observation: ResetSignal & { weeklyResetAtMs: number | null } = { status, checkedAt, deadlineMs, postId, weeklyResetAtMs: null };
  const result = { codexReset, observation };
  if (openai?.provider !== "openai" || openai.source !== "openai-chatgpt-companion-experimental" || openai.status !== "fresh"
    || openai.capturedAt === null || !openai.cache || now < openai.capturedAt || now - openai.capturedAt >= openai.cache.ttlMs) return result;

  const current = (window: Window): window is Window & { usedPercent: number; windowMinutes: number; resetsAt: number } =>
    window.status === "fresh" && window.usedPercent !== null && window.windowMinutes !== null
    && window.resetsAt !== null && window.resetsAt * 1000 > now;
  const plans = openai.windows.filter((window) => window.group === "ChatGPT plan" && window.windowMinutes === WEEK_MINUTES);
  const weekly = plans[0];
  if (plans.length !== 1 || !weekly || !current(weekly)) return result;
  const weeklyResetAtMs = weekly.resetsAt * 1000;
  const elapsed = 1 - (weeklyResetAtMs - openai.capturedAt) / (WEEK_MINUTES * 60_000);
  if (elapsed < 0) return result;
  observation.weeklyResetAtMs = weeklyResetAtMs;

  if (status === "announced" && signal.validUntilMs !== undefined && now < signal.validUntilMs
    && postId && deadlineMs !== null && deadlineMs > now && deadlineMs - now <= DAY_MS
    && deadlineMs < weeklyResetAtMs && !observedWindowChange(entries, postId, weeklyResetAtMs)) {
    const ahead = weekly.usedPercent > elapsed * 100;
    codexReset.eligible = openai.windows.every((window) => current(window)
      && window.usedPercent < (ahead && window.windowMinutes < WEEK_MINUTES ? 70 : 80));
  }
  return result;
}
