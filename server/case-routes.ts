import { Router } from "express";
import type { Authenticate } from "./auth.js";
import type { Store } from "./store.js";
import { z } from "zod";
import { normalize, transition, type Match } from "./domain.js";
import { owns } from "./policies.js";
import { WorkflowError } from "./errors.js";
import { notify, record } from "./audit.js";
import { VerificationAgent } from "./verification.js";
import { RecoveryAgent } from "./recovery.js";
export function caseRoutes(store: Store, actor: Authenticate, key: string) {
  const router = Router();
  const shortText = z
    .string()
    .trim()
    .min(3)
    .max(100)
    .refine((value) => normalize(value).length >= 3);
  const verifier = new VerificationAgent(key);
  const recovery = new RecoveryAgent(key);
  router.post("/cases/:id/answer", async (req, res) => {
    const who = await actor(req),
      answer = shortText.parse(req.body?.answer);
    const status = await store.update(who.scope, (state) => {
      const match = owns(state, who, req.params.id);
      if (state.reports[match.lost].owner !== who.id)
        throw new WorkflowError(404, "Case unavailable.");
      verifier.evaluate(state, match, answer);
      return match.status;
    });
    res.json({ status });
  });
  router.post("/cases/:id/review", async (req, res) => {
    const who = await actor(req),
      approve = z.boolean().parse(req.body?.approve);
    const status = await store.update(who.scope, (state) => {
      const match = owns(state, who, req.params.id);
      const found = state.reports[match.found];
      if (found.owner !== who.id || match.status !== "review")
        throw new WorkflowError(404, "Review unavailable.");
      match.status = transition(
        match.status,
        approve ? "verified" : "rejected",
      );
      delete state.claims[match.id];
      const owner = state.reports[match.lost].owner;
      notify(
        state,
        owner,
        match.id,
        approve
          ? "Finder approved your ownership claim."
          : "Finder declined your ownership claim.",
      );
      record(
        state,
        [found.owner, owner],
        "Verification",
        "Finder " + (approve ? "approved" : "declined") + " ownership review",
        "Human decision",
      );
      return match.status;
    });
    res.json({ status });
  });
  router.post("/cases/:id/code", async (req, res) => {
    const who = await actor(req);
    const code = await store.update(who.scope, (state) =>
      recovery.issue(state, owns(state, who, req.params.id), who.id),
    );
    res.json({ code });
  });
  router.post("/cases/:id/handover", async (req, res) => {
    const who = await actor(req),
      code = z
        .string()
        .regex(/^\d{8}$/)
        .parse(req.body?.code);
    const ok = await store.update(who.scope, (state) =>
      recovery.confirm(state, owns(state, who, req.params.id), who.id, code),
    );
    if (!ok)
      throw new WorkflowError(
        422,
        "The code is invalid, expired or unavailable.",
      );
    res.json({ status: "recovered" } satisfies Pick<Match, "status">);
  });

  return router;
}
