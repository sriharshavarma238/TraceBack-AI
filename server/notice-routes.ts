import { Router } from "express";
import type { Authenticate } from "./auth.js";
import type { Store } from "./store.js";
import { WorkflowError } from "./errors.js";
export function noticeRoutes(store: Store, actor: Authenticate) {
  const router = Router();
  router.post("/notices/read-all", async (req, res) => {
    const who = await actor(req);
    await store.update(who.scope, (state) => {
      for (const notice of state.notices)
        if (notice.owner === who.id) notice.read = true;
    });
    res.sendStatus(204);
  });
  router.post("/notices/:id/read", async (req, res) => {
    const who = await actor(req);
    await store.update(who.scope, (state) => {
      const notice = state.notices.find(
        (item) => item.owner === who.id && item.id === req.params.id,
      );
      if (!notice) throw new WorkflowError(404, "Notification unavailable.");
      notice.read = true;
    });
    res.sendStatus(204);
  });

  return router;
}
