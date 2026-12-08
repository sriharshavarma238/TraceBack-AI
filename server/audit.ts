import { randomUUID } from "node:crypto";
import type { State, Event } from "./domain.js";

export function record(
  state: State,
  people: string[],
  agent: string,
  summary: string,
  tool: string,
  status: Event["status"] = "completed",
  start = Date.now(),
) {
  state.events.push({
    id: randomUUID(),
    at: Date.now(),
    start,
    agent,
    summary,
    tool,
    status,
    people,
  });
  if (state.events.length > 220) state.events.shift();
}
export function notify(
  state: State,
  owner: string,
  caseId: string,
  text: string,
) {
  state.notices.push({
    id: randomUUID(),
    owner,
    caseId,
    text,
    at: Date.now(),
    read: false,
  });
  if (state.notices.length > 120) state.notices.shift();
}
export function reserveQuota(state: State, limit: number, now = Date.now()) {
  const day = new Date(now).toISOString().slice(0, 10);
  if (state.quota.day !== day) state.quota = { day, count: 0 };
  if (state.quota.count >= limit) return false;
  state.quota.count++;
  return true;
}
