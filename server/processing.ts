import type { Report } from "./domain.js";

export const MAX_PROCESSING_ATTEMPTS = 3;
export const LEASE_DURATION_MS = 30_000;

export function nextProcessingTime(report: Report) {
  if (
    report.job === "done" ||
    report.withdrawnAt ||
    report.attempts >= MAX_PROCESSING_ATTEMPTS
  )
    return null;
  return Math.max(report.nextRun, report.lease?.until ?? 0);
}

export function canProcess(report: Report, now: number) {
  const next = nextProcessingTime(report);
  return next !== null && next <= now;
}

export function processingStatus(report: Report, now: number) {
  if (report.job === "done") return "completed";
  if ((report.lease?.until ?? 0) > now) return "running";
  return report.attempts >= MAX_PROCESSING_ATTEMPTS ? "failed" : "pending";
}
