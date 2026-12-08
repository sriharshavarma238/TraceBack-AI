import { Router } from "express";
import type { Authenticate } from "./auth.js";
import type { Store } from "./store.js";
import { z } from "zod";
import { reportInput } from "./domain.js";
import type { SubmitReport } from "./report-service.js";
import { canWithdraw } from "./policies.js";
import { WorkflowError } from "./errors.js";
export function reportRoutes(
  store: Store,
  actor: Authenticate,
  submit: SubmitReport,
) {
  const router = Router();

  router.post("/reports", async (req, res) => {
    const who = await actor(req);
    const requestId = z.uuid().parse(req.get("idempotency-key"));
    const id = await submit(who, reportInput.parse(req.body), requestId);
    res.status(201).json({ id });
  });
  router.get("/reports/:id/photo", async (req, res) => {
    const who = await actor(req),
      state = await store.readCore(who.scope),
      id = req.params.id;
    const photo =
      state.reports[id]?.owner === who.id
        ? await store.photo(who.scope, id)
        : null;
    if (!photo) throw new WorkflowError(404, "Photo unavailable.");
    res.type("jpeg").send(Buffer.from(photo, "base64"));
  });
  router.post("/reports/:id/withdraw", async (req, res) => {
    const who = await actor(req);
    await store.update(who.scope, (state) => {
      const report = state.reports[req.params.id];
      if (!report || report.owner !== who.id)
        throw new WorkflowError(404, "Report unavailable.");
      if (report.withdrawnAt) return;
      if (!canWithdraw(report, state.matches))
        throw new WorkflowError(
          409,
          "A report with an active or recovered investigation cannot be withdrawn.",
        );
      report.withdrawnAt = Date.now();
      delete report.lease;
    });
    res.sendStatus(204);
  });

  return router;
}
