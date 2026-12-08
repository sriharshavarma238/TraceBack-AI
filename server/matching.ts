import { compare, type Report, type State, type Weights } from "./domain.js";

export class MatchingAgent {
  constructor(private weights?: Weights) {}
  rank(report: Report, state: State) {
    return Object.values(state.reports)
      .filter(
        (r) =>
          r.id !== report.id &&
          r.kind !== report.kind &&
          r.owner !== report.owner &&
          r.category === report.category &&
          !r.closed &&
          !r.withdrawnAt &&
          r.job === "done" &&
          (!r.occurred ||
            !report.occurred ||
            Math.abs(Date.parse(r.occurred) - Date.parse(report.occurred)) <=
              14 * 86400000),
      )
      .sort((a, b) => b.created - a.created)
      .slice(0, 32)
      .map((other) => {
        const [lost, found] =
          report.kind === "lost" ? [report, other] : [other, report];
        return { lost, found, ...compare(lost, found, this.weights) };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  }
}
export class InvestigationAgent {
  constructor(
    private threshold = 65,
    private minimum = 28,
  ) {}
  decide(candidate: ReturnType<MatchingAgent["rank"]>[number]) {
    if (candidate.contradictions.length)
      return candidate.score >= this.minimum ? "ambiguous" : "rejected";
    return candidate.score >= this.threshold
      ? "challenge"
      : candidate.score >= this.minimum
        ? "ambiguous"
        : "rejected";
  }
}
