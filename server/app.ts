import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import express, { type Request, type Response } from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import sharp from "sharp";
import { z, ZodError } from "zod";
import {
  digest,
  normalize,
  reportInput,
  transition,
  type Input,
  type Match,
  type Report,
  type State,
  type Weights,
} from "./domain.js";
import {
  InvestigationAgent,
  MatchingAgent,
  notify,
  Orchestrator,
  PerceptionAgent,
  ownershipQuestion,
  automaticAttemptsLeft,
  record,
  reserveQuota,
  RecoveryAgent,
  VerificationAgent,
  WorkflowError,
  type Provider,
  type EmbeddingProvider,
} from "./agents.js";
import type { Store } from "./store.js";

interface Actor {
  scope: string;
  id: string;
  demo: boolean;
  synthetic?: boolean;
}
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
  processing:
    r.job === "done"
      ? "completed"
      : (r.lease?.until ?? 0) > Date.now()
        ? "running"
        : r.attempts >= 3
          ? "failed"
          : "pending",
  closed: r.closed,
  withdrawnAt: r.withdrawnAt,
  hasPhoto:
    r.hasPhoto ??
    (r.kind === "found" || (!!r.evidence && r.evidence.reason !== "No photo")),
});
const compareReport = (r: Report) => ({
  category: r.category,
  kind: r.kind,
  occurred: r.occurred,
  evidenceMode: r.evidence?.mode,
});
const canWithdraw = (report: Report, matches: State["matches"]) =>
  !report.closed &&
  !report.withdrawnAt &&
  !Object.values(matches).some(
    (match) =>
      (match.lost === report.id || match.found === report.id) &&
      match.status !== "rejected",
  );
const shortText = z
  .string()
  .trim()
  .min(3)
  .max(100)
  .refine((value) => normalize(value).length >= 3);
const demoSchema = z.enum([
  "success",
  "ambiguous",
  "fraud",
  "unrelated",
  "missing",
]);
export async function safeImage(data: string) {
  const match =
    /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(data);
  if (!match) throw new WorkflowError(400, "Use a PNG, JPEG or WebP photo.");
  try {
    const image = sharp(Buffer.from(match[2], "base64"), {
      limitInputPixels: 12_000_000,
      failOn: "error",
    });
    const meta = await image.metadata();
    if (
      meta.format !== match[1] ||
      !meta.width ||
      !meta.height ||
      meta.width > 6000 ||
      meta.height > 6000 ||
      (meta.pages ?? 1) > 1
    )
      throw new Error();
    const compressed = await image
      .rotate()
      .resize(600, 600, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 70 })
      .toBuffer();
    if (compressed.length > 90000) throw new Error();
    return compressed.toString("base64");
  } catch {
    throw new WorkflowError(
      400,
      "The photo could not be processed within the image limits.",
    );
  }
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
  const verifier = new VerificationAgent(key),
    recovery = new RecoveryAgent(key);
  const sign = (s: string) =>
    createHmac("sha256", key).update(s).digest("base64url");
  async function actor(req: Request): Promise<Actor> {
    const token = req.get("authorization")?.match(/^Bearer (\S+)$/)?.[1] ?? "";
    const match =
      /^(demo_[a-f0-9-]{36})\.(owner|finder)\.(\d{13})\.([\w-]{43})$/.exec(
        token,
      );
    if (match) {
      const [, scope, id, expires, signature] = match;
      if (
        Number(expires) > Date.now() &&
        timingSafeEqual(
          Buffer.from(signature),
          Buffer.from(sign(scope + "." + id + "." + expires)),
        )
      )
        return { scope, id, demo: true };
    } else if (token && options.verify) {
      try {
        return {
          scope: "campus",
          id: await options.verify(token),
          demo: false,
        };
      } catch {
        /* Invalid credentials */
      }
    }
    throw new WorkflowError(401, "Sign in or start an isolated demo.");
  }
  const owns = (state: State, who: Actor, id: string) => {
    const match = state.matches[id];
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
  async function submit(who: Actor, input: Input, requestId: string) {
    if (input.kind === "found" && !input.image)
      throw new WorkflowError(400, "Add a photo for the found item.");
    if (input.occurred && Date.parse(input.occurred) > Date.now() + 60000)
      throw new WorkflowError(400, "Enter a date and time in the past.");
    const { image, secret, aiConsent, semanticConsent, ...info } = input;
    const requestKey = sign(who.id + ":" + requestId);
    const fingerprint = sign(JSON.stringify(input));
    const replay = (state: Pick<State, "requestFingerprints" | "requests">) => {
      const prior = state.requestFingerprints?.[requestKey];
      if (prior && prior !== fingerprint)
        throw new WorkflowError(
          409,
          "This submission key already belongs to a different report.",
        );
      return state.requests[requestKey];
    };
    const previous = replay(await store.readCore(who.scope));
    if (previous) {
      await orchestrator.process(who.scope, previous);
      return previous;
    }
    const photo = image ? await safeImage(image) : "";
    const id = await store.update(who.scope, (state) => {
      const previous = replay(state);
      if (previous) return previous;
      const all = Object.values(state.reports);
      if (
        all.length >= (who.demo ? 12 : 100) ||
        all.filter(
          (r) => r.owner === who.id && r.created > Date.now() - 86400000,
        ).length >= 10
      )
        throw new WorkflowError(429, "Report limit reached.");
      const id = randomUUID();
      state.reports[id] = {
        ...info,
        id,
        owner: who.id,
        created: Date.now(),
        job: "pending",
        attempts: 0,
        nextRun: 0,
        closed: false,
        hasPhoto: !!photo,
      };
      state.privateEvidence[id] = {
        image: photo,
        answer: digest(key, id, secret),
        consent:
          aiConsent &&
          (!who.demo || (who.synthetic === true && options.demoAi === true)),
        semanticConsent:
          semanticConsent &&
          (!who.demo || (who.synthetic === true && options.demoAi === true)),
      };
      state.requests[requestKey] = id;
      (state.requestFingerprints ??= {})[requestKey] = fingerprint;
      return id;
    });
    await orchestrator.process(who.scope, id);
    return id;
  }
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
  app.post(
    "/api/demo",
    rateLimit({
      windowMs: 3600000,
      limit: 12,
      legacyHeaders: false,
      message: { error: "Demo session limit reached." },
    }),
    async (req, res) => {
      const scenario = demoSchema.optional().parse(req.body?.scenario);
      const scope = "demo_" + randomUUID(),
        expires = Date.now() + 2 * 3600000;
      if (
        !(await store.update("demo-budget", (state) => reserveQuota(state, 60)))
      )
        throw new WorkflowError(
          429,
          "The daily demo session limit has been reached.",
        );
      await store.update(scope, (state) => {
        state.expiresAt = expires + 60000;
      });
      const tokens = Object.fromEntries(
        ["owner", "finder"].map((id) => {
          const data = [scope, id, expires].join(".");
          return [id, data + "." + sign(data)];
        }),
      );
      if (scenario) {
        const who = (id: string): Actor => ({
          scope,
          id,
          demo: true,
          synthetic: true,
        });
        const photo = await sharp({
          create: {
            width: 240,
            height: 240,
            channels: 3,
            background: "#e9e4d8",
          },
        })
          .composite([
            {
              input: Buffer.from(
                '<svg width="240" height="240"><rect x="92" y="48" width="56" height="149" rx="22" fill="#35566c"/><rect x="105" y="35" width="32" height="20" rx="5" fill="#172832"/><circle cx="122" cy="118" r="11" fill="#eff2e3"/></svg>',
              ),
            },
          ])
          .jpeg()
          .toBuffer();
        const base = {
          category: "Bottle" as const,
          name: "Blue trail bottle",
          description: "Steel trail bottle with a white circle and dark cap",
          place: "Library study desks",
          occurred: new Date(Date.now() - 3600000).toISOString(),
          secret: "silver star under cap",
          instructions: "Meet at the staffed library desk.",
          aiConsent: true,
          semanticConsent: true,
        };
        const { occurred, ...withoutTime } = base;
        await submit(
          who("owner"),
          {
            ...withoutTime,
            ...(scenario === "missing" ? {} : { occurred }),
            kind: "lost",
          },
          "seed-lost",
        );
        await submit(
          who("finder"),
          {
            ...base,
            kind: "found",
            ...(scenario === "unrelated"
              ? {
                  category: "Other",
                  description: "A travel mug reported in a separate incident",
                }
              : {}),
            name: scenario === "ambiguous" ? "Red trail bottle" : base.name,
            place: scenario === "ambiguous" ? "Sports pavilion" : base.place,
            image: "data:image/jpeg;base64," + photo.toString("base64"),
          },
          "seed-found",
        );
      }
      res.status(201).json({ tokens, scenario: scenario ?? "custom" });
    },
  );
  app.get("/api/workspace", async (req, res) => {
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
  app.post("/api/reports", async (req, res) => {
    const who = await actor(req);
    const requestId = z.uuid().parse(req.get("idempotency-key"));
    const id = await submit(who, reportInput.parse(req.body), requestId);
    res.status(201).json({ id });
  });
  app.get("/api/reports/:id/photo", async (req, res) => {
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
  app.post("/api/reports/:id/withdraw", async (req, res) => {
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
  app.post("/api/cases/:id/answer", async (req, res) => {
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
  app.post("/api/cases/:id/review", async (req, res) => {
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
  app.post("/api/cases/:id/code", async (req, res) => {
    const who = await actor(req);
    const code = await store.update(who.scope, (state) =>
      recovery.issue(state, owns(state, who, req.params.id), who.id),
    );
    res.json({ code });
  });
  app.post("/api/cases/:id/handover", async (req, res) => {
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
  app.post("/api/notices/read-all", async (req, res) => {
    const who = await actor(req);
    await store.update(who.scope, (state) => {
      for (const notice of state.notices)
        if (notice.owner === who.id) notice.read = true;
    });
    res.sendStatus(204);
  });
  app.post("/api/notices/:id/read", async (req, res) => {
    const who = await actor(req);
    await store.update(who.scope, (state) => {
      const item = state.notices.find(
        (n) => n.owner === who.id && n.id === req.params.id,
      );
      if (!item) throw new WorkflowError(404, "Notification unavailable.");
      item.read = true;
    });
    res.sendStatus(204);
  });
  app.use("/api", (_req, res) =>
    res.status(404).json({ error: "Endpoint unavailable." }),
  );
  app.use(
    (
      error: unknown,
      _req: Request,
      res: Response,
      next: express.NextFunction,
    ) => {
      if (res.headersSent) {
        next(error);
        return;
      }
      if (error instanceof WorkflowError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      if (error instanceof ZodError) {
        res.status(400).json({
          error:
            "Check " +
            (error.issues[0]?.path.join(".") || "the submitted values") +
            ".",
        });
        return;
      }
      if (
        typeof error === "object" &&
        error &&
        "status" in error &&
        (error.status === 400 || error.status === 413)
      ) {
        res
          .status(error.status)
          .json({ error: "Invalid or oversized request." });
        return;
      }
      res.status(500).json({
        error: "The request could not be completed. Try again shortly.",
      });
    },
  );
  return { app, orchestrator };
}
