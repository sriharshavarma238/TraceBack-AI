import {
  agrees,
  digest,
  handoverCode,
  transition,
  type Match,
  type State,
} from "./domain.js";
import { record, notify } from "./audit.js";
import { WorkflowError } from "./errors.js";

export class RecoveryAgent {
  constructor(private key: string) {}
  issue(state: State, match: Match, actor: string, now = Date.now()) {
    if (
      match.status !== "verified" ||
      state.reports[match.lost].owner !== actor ||
      state.reports[match.found].closed ||
      state.reports[match.lost].closed
    )
      throw new WorkflowError(409, "Handover is unavailable.");
    if (
      Object.values(state.matches).some(
        (m) =>
          (m.lost === match.lost || m.found === match.found) &&
          (m.code?.expires ?? 0) > now,
      )
    )
      throw new WorkflowError(409, "An active handover code already exists.");
    const code = handoverCode();
    match.code = {
      hash: digest(this.key, match.id, code),
      expires: now + 10 * 60_000,
      tries: 0,
    };
    record(
      state,
      [actor, state.reports[match.found].owner],
      "Recovery",
      "Issued a ten-minute handover code",
      "Cryptographic random number",
    );
    return code;
  }
  confirm(
    state: State,
    match: Match,
    actor: string,
    code: string,
    now = Date.now(),
  ) {
    const found = state.reports[match.found],
      lost = state.reports[match.lost];
    if (
      match.status !== "verified" ||
      found.owner !== actor ||
      found.closed ||
      lost.closed ||
      !match.code ||
      match.code.expires <= now ||
      match.code.tries >= 5
    )
      return false;
    match.code.tries++;
    if (!agrees(match.code.hash, digest(this.key, match.id, code)))
      return false;
    delete match.code;
    match.status = transition(match.status, "recovered");
    found.closed = lost.closed = true;
    match.recoveredAt = now;
    for (const other of Object.values(state.matches)) {
      if (
        other.id !== match.id &&
        (other.lost === lost.id || other.found === found.id) &&
        other.status !== "recovered" &&
        other.status !== "rejected"
      ) {
        other.status = transition(other.status, "rejected");
        delete other.code;
        delete state.claims[other.id];
      }
    }
    for (const owner of [lost.owner, found.owner])
      notify(state, owner, match.id, "Handover confirmed. The case is closed.");
    record(
      state,
      [lost.owner, found.owner],
      "Recovery",
      "Handover confirmed and reports closed",
      "Single-use code and atomic transaction",
    );
    return true;
  }
}
