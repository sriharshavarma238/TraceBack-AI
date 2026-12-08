import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import type { Weights } from "./domain.js";
import { InvestigationAgent, MatchingAgent } from "./matching.js";
import { PerceptionAgent } from "./perception.js";
import { Orchestrator } from "./orchestrator.js";
import type { Provider, EmbeddingProvider } from "./gemini.js";
import type { Store } from "./store.js";
import { createAuthentication } from "./auth.js";
import { createReportSubmission } from "./report-service.js";
import { reportRoutes } from "./report-routes.js";
import { caseRoutes } from "./case-routes.js";
import { noticeRoutes } from "./notice-routes.js";
import { workspaceRoutes } from "./workspace-routes.js";
import { demoRoutes } from "./demo-routes.js";
import { handleHttpError } from "./http-errors.js";
interface Options {
  store: Store;
  key: string;
  verify?: (token: string) => Promise<string>;
  provider?: Provider;
  embed?: EmbeddingProvider;
  demoAi?: boolean;
  aiLimit?: number;
  threshold?: number;
  weights?: Weights;
  firebase?: Record<string, string>;
  trustProxy?: boolean;
}
export function createApp(options: Options) {
  const { store, key } = options;
  const authDomain = options.firebase?.authDomain ?? "";
  const authOrigin = /^[a-z0-9-]+\.firebaseapp\.com$/i.test(authDomain)
    ? "https://" + authDomain
    : null;
  const app = express();
  if (options.trustProxy) app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(
    helmet({
      strictTransportSecurity: options.trustProxy ? undefined : false,
      crossOriginOpenerPolicy: authOrigin
        ? { policy: "same-origin-allow-popups" }
        : undefined,
      contentSecurityPolicy: {
        directives: {
          "img-src": ["'self'", "data:", "blob:"],
          ...(authOrigin
            ? {
                "script-src": ["'self'", "https://apis.google.com"],
                "frame-src": [authOrigin],
              }
            : {}),
          "connect-src": [
            "'self'",
            "https://identitytoolkit.googleapis.com",
            "https://securetoken.googleapis.com",
          ],
        },
      },
    }),
  );
  app.use(
    "/api",
    rateLimit({
      windowMs: 60_000,
      limit: 100,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "Too many requests. Try again in a minute." },
    }),
  );
  app.use("/api", express.json({ limit: "640kb" }));
  app.use("/api", (req, res, next) => {
    if (req.method === "POST" && !req.is("application/json")) {
      res.status(415).json({ error: "Send JSON for this request." });
      return;
    }
    next();
  });
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  const orchestrator = new Orchestrator(
    store,
    new PerceptionAgent(
      store,
      options.provider,
      options.aiLimit,
      options.embed,
    ),
    new MatchingAgent(options.weights),
    new InvestigationAgent(options.threshold),
  );
  app.get("/api/health", (_req, res) => {
    const commit = process.env.RENDER_GIT_COMMIT;
    res.json({
      ok: true,
      ...(/^[a-f0-9]{40}$/.test(commit ?? "") ? { commit } : {}),
    });
  });
  app.get("/api/config", (_req, res) =>
    res.json({ firebase: options.firebase ?? null }),
  );

  const { authenticate, sign } = createAuthentication(key, options.verify);
  const submit = createReportSubmission(
    store,
    orchestrator,
    sign,
    key,
    options.demoAi === true,
  );
  app.use(
    "/api",
    demoRoutes(store, submit, sign),
    workspaceRoutes(store, authenticate),
    reportRoutes(store, authenticate, submit),
    caseRoutes(store, authenticate, key),
    noticeRoutes(store, authenticate),
  );
  app.use("/api", (_req, res) =>
    res.status(404).json({ error: "Endpoint unavailable." }),
  );
  app.use(handleHttpError);
  return { app, orchestrator };
}
