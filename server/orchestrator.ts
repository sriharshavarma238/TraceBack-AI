import {
  canProcess,
  LEASE_DURATION_MS,
  MAX_PROCESSING_ATTEMPTS,
} from "./processing.js";
import { randomUUID } from "node:crypto";
import type { Store } from "./store.js";
import type { PerceptionAgent } from "./perception.js";
import type { InvestigationAgent, MatchingAgent } from "./matching.js";
import { record, notify } from "./audit.js";

export class Orchestrator {
  private active = false;
  private lastPrune = 0;
  constructor(
    private store: Store,
    private perception: PerceptionAgent,
    private matching: MatchingAgent,
    private investigation: InvestigationAgent,
  ) {}
  async process(scope: string, id: string) {
    const key = randomUUID(),
      start = Date.now();
    const work = await this.store.update(scope, (state) => {
      const report = state.reports[id];
      if (!report || !canProcess(report, start)) return;
      report.lease = { key, until: start + LEASE_DURATION_MS };
      report.attempts++;
      return { report, proof: state.privateEvidence[id] };
    });
    if (!work) return;
    try {
      const evidence = await this.perception.analyze(scope, work.report, {
        ...work.proof,
        image: await this.store.photo(scope, id),
      });
      const semantic = await this.perception.semantic(
        scope,
        work.report,
        work.proof,
      );
      await this.store.update(scope, (state) => {
        const report = state.reports[id];
        if (report.lease?.key !== key || report.withdrawnAt) return;
        report.evidence = evidence;
        if (semantic?.vector) report.embedding = semantic.vector;
        report.job = "done";
        delete report.lease;
        record(
          state,
          [report.owner],
          "Perception",
          evidence.reason,
          evidence.mode === "gemini"
            ? "Gemini image analysis"
            : "Deterministic fallback",
          evidence.mode === "gemini" ? "completed" : "fallback",
          start,
        );
        if (semantic)
          record(
            state,
            [report.owner],
            "Perception",
            semantic.tool,
            "Text similarity provider",
            semantic.status,
            start,
          );
        const ranked = this.matching.rank(report, state);
        record(
          state,
          [report.owner],
          "Matching",
          ranked.length + " candidates ranked",
          "Category and time filter, lexical and structured scoring",
        );
        for (const { lost, found, ...comparison } of ranked) {
          const id = lost.id + "_" + found.id;
          if (state.matches[id]) continue;
          const status = this.investigation.decide({
            lost,
            found,
            ...comparison,
          });
          state.matches[id] = {
            ...comparison,
            id,
            lost: lost.id,
            found: found.id,
            status,
            attempts: 0,
            created: Date.now(),
          };
          record(
            state,
            [lost.owner, found.owner],
            "Investigation",
            "Evidence strength " +
              comparison.score +
              " / 100. " +
              comparison.contradictions.length +
              " contradictions.",
            "Evidence policy",
          );
          if (status === "challenge" || status === "ambiguous") {
            record(
              state,
              [lost.owner, found.owner],
              "Verification",
              "Prepared a private ownership challenge",
              "Private evidence policy",
            );
            notify(
              state,
              lost.owner,
              id,
              status === "challenge"
                ? "Potential match ready for ownership verification"
                : "Ambiguous lead needs additional evidence",
            );
          }
        }
      });
    } catch {
      await this.store.update(scope, (state) => {
        const report = state.reports[id];
        if (report.lease?.key !== key) return;
        delete report.lease;
        report.nextRun = Date.now() + 1000 * 2 ** report.attempts;
        record(
          state,
          [report.owner],
          "Orchestration",
          "Processing interrupted. Retry " +
            report.attempts +
            " of " +
            MAX_PROCESSING_ATTEMPTS +
            ".",
          "Workflow transaction",
          "failed",
          start,
        );
      });
    }
  }
  async tick() {
    if (this.active) return;
    this.active = true;
    try {
      const now = Date.now();
      if (now - this.lastPrune >= 300000) {
        await this.store.prune(now);
        this.lastPrune = now;
      }
      for (const scope of await this.store.scopes()) {
        if (scope === "system" || scope === "demo-budget") continue;
        const state = await this.store.readCore(scope);
        for (const r of Object.values(state.reports)
          .filter((report) => canProcess(report, Date.now()))
          .slice(0, 3))
          await this.process(scope, r.id);
      }
    } finally {
      this.active = false;
    }
  }
}
