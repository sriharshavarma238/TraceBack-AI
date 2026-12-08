import {
  agrees,
  digest,
  normalize,
  transition,
  type Match,
  type Report,
  type State,
} from "./domain.js";
import { record, notify } from "./audit.js";
import { WorkflowError } from "./errors.js";

const question =
  "Describe the distinctive private marking or feature that only the owner would know.";
export function ownershipQuestion(category: Report["category"]) {
  switch (category) {
    case "Bottle":
      return question + " Consider the cap, base, or a mark hidden from view.";
    case "Backpack":
      return question + " Consider the lining or an inside pocket.";
    case "Electronics":
      return question + " Avoid sharing passwords, PINs, or account details.";
    default:
      return question;
  }
}
export function automaticAttemptsLeft(
  state: Pick<State, "reports" | "matches">,
  match: Match,
) {
  const claimant = state.reports[match.lost].owner;
  const used = Object.values(state.matches).reduce(
    (count, candidate) =>
      candidate.found === match.found &&
      state.reports[candidate.lost].owner === claimant
        ? count + candidate.attempts
        : count,
    0,
  );
  return Math.max(0, 3 - used);
}
export class VerificationAgent {
  constructor(private key: string) {}
  evaluate(state: State, match: Match, answer: string) {
    if (!["challenge", "ambiguous"].includes(match.status))
      throw new WorkflowError(409, "This case is no longer accepting answers.");
    const remaining = automaticAttemptsLeft(state, match);
    match.attempts++;
    const found = state.reports[match.found];
    const correct = agrees(
      state.privateEvidence[found.id].answer,
      digest(this.key, found.id, answer),
    );
    if (
      remaining === 0 ||
      match.status === "ambiguous" ||
      found.category === "Sensitive"
    )
      match.status = transition(match.status, "review");
    else if (correct) match.status = transition(match.status, "verified");
    else if (remaining === 1) match.status = transition(match.status, "review");
    if (match.status === "review") state.claims[match.id] = normalize(answer);
    record(
      state,
      [found.owner, state.reports[match.lost].owner],
      "Verification",
      match.status === "challenge"
        ? "Answer did not satisfy the ownership challenge"
        : "Claim moved to " + match.status,
      "Normalized ownership evidence",
    );
    notify(
      state,
      state.reports[match.lost].owner,
      match.id,
      "Ownership status: " + match.status,
    );
    if (match.status === "verified" || match.status === "review")
      notify(state, found.owner, match.id, "Ownership status: " + match.status);
  }
}
