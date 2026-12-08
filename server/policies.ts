import type { Actor } from "./auth.js";
import type { State, Report } from "./domain.js";
import { WorkflowError } from "./errors.js";
export const owns = (state: State, who: Actor, id: string) => {
  const match = Object.hasOwn(state.matches, id)
    ? state.matches[id]
    : undefined;
  if (
    !match ||
    ![
      state.reports[match.lost].owner,
      state.reports[match.found].owner,
    ].includes(who.id)
  )
    throw new WorkflowError(404, "Case unavailable.");
  return match;
};
export const canWithdraw = (report: Report, matches: State["matches"]) =>
  !report.closed &&
  !report.withdrawnAt &&
  !Object.values(matches).some(
    (match) =>
      (match.lost === report.id || match.found === report.id) &&
      match.status !== "rejected",
  );
