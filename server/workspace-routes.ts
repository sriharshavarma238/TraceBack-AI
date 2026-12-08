import { processingStatus } from "./processing.js";
import { Router } from "express";
import type { Authenticate } from "./auth.js";
import type { Store } from "./store.js";
import type { Report } from "./domain.js";
import { canWithdraw } from "./policies.js";
import { ownershipQuestion, automaticAttemptsLeft } from "./verification.js";
export function workspaceRoutes(store: Store, actor: Authenticate) {
  const router = Router();
  const cleanReport = (r: Report) => ({
    id: r.id,
    kind: r.kind,
    name: r.name,
    category: r.category,
    description: r.description,
    place: r.place,
    occurred: r.occurred,
    point: r.point,
    created: r.created,
    evidenceMode: r.evidence?.mode,
    evidence: r.evidence,
    job: r.job,
    attempts: r.attempts,
    processing: processingStatus(r, Date.now()),
    closed: r.closed,
    withdrawnAt: r.withdrawnAt,
    hasPhoto:
      r.hasPhoto ??
      (r.kind === "found" ||
        (!!r.evidence && r.evidence.reason !== "No photo")),
  });
  const compareReport = (r: Report) => ({
    category: r.category,
    kind: r.kind,
    occurred: r.occurred,
    evidenceMode: r.evidence?.mode,
  });

  router.get("/workspace", async (req, res) => {
    const who = await actor(req),
      state = await store.readCore(who.scope);
    const reports = Object.values(state.reports)
      .filter((r) => r.owner === who.id)
      .sort((a, b) => b.created - a.created);
    const cases = Object.values(state.matches)
      .filter((m) =>
        [state.reports[m.lost].owner, state.reports[m.found].owner].includes(
          who.id,
        ),
      )
      .filter((m) => m.status !== "rejected" || m.attempts > 0)
      .sort((a, b) => b.created - a.created)
      .slice(0, 40);
    res.json({
      demo: who.demo,
      reports: reports.map((report) => ({
        ...cleanReport(report),
        canWithdraw: canWithdraw(report, state.matches),
      })),
      cases: cases.map((m) => {
        const { code, ...view } = m;
        const owner = state.reports[m.lost].owner === who.id;
        return {
          ...view,
          automaticAttemptsLeft:
            owner &&
            state.reports[m.found].category !== "Sensitive" &&
            m.status === "challenge"
              ? automaticAttemptsLeft(state, m)
              : 0,
          role: owner ? "owner" : "finder",
          lostReport: owner
            ? cleanReport(state.reports[m.lost])
            : compareReport(state.reports[m.lost]),
          foundReport: owner
            ? compareReport(state.reports[m.found])
            : cleanReport(state.reports[m.found]),
          question:
            owner && ["challenge", "ambiguous"].includes(m.status)
              ? ownershipQuestion(state.reports[m.found].category)
              : null,
          submittedAnswer:
            !owner && m.status === "review" ? state.claims[m.id] : undefined,
          instructions: ["verified", "recovered"].includes(m.status)
            ? state.reports[m.found].instructions
            : null,
          codeExpires: code?.expires ?? null,
        };
      }),
      notices: state.notices
        .filter((n) => n.owner === who.id)
        .slice(-40)
        .reverse(),
      events: state.events
        .filter((e) => e.people.includes(who.id))
        .slice(-50)
        .reverse()
        .map(({ people, ...e }) => ({ ...e, participantCount: people.length })),
    });
  });

  return router;
}
