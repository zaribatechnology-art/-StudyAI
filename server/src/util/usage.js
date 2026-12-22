function dayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// key -> count. Keyed per user AND per day so one student's usage never
// exhausts another student's allowance (falls back to a global bucket when no
// userId is available).
const daily = new Map();

export const AI_LIMIT = Math.max(1, Number(process.env.AI_DAILY_LIMIT) || 20);

export const ALLOWANCE_EXCEEDED_MESSAGE =
  "You've used today's free study allowance. It resets at midnight — try again a bit later.";

function keyFor(userId, date = new Date()) {
  return `${userId || "global"}|${dayKey(date)}`;
}

/**
 * Throws before any AI request is sent once today's allowance is spent, so the
 * app blocks cleanly with a friendly message instead of failing mid-generation.
 */
export function ensureAiBudget(userId) {
  if ((daily.get(keyFor(userId)) || 0) >= AI_LIMIT) {
    const err = new Error(ALLOWANCE_EXCEEDED_MESSAGE);
    err.code = "AI_LIMIT";
    throw err;
  }
}

/**
 * Counts one usage ONLY after the AI actually answered (a real request that
 * consumed allowance). Failed, retried or unreachable calls are never counted.
 */
export function trackAiCall(userId) {
  daily.set(keyFor(userId), (daily.get(keyFor(userId)) || 0) + 1);
}

export function getAiUsage(userId) {
  const used = daily.get(keyFor(userId)) || 0;
  const now = new Date();
  const resetsAt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
  return { used, limit: AI_LIMIT, resetsAt: resetsAt.toISOString() };
}
