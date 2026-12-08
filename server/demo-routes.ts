import { Router } from "express";
import type { Store } from "./store.js";
import { randomUUID } from "node:crypto";
import rateLimit from "express-rate-limit";
import sharp from "sharp";
import { z } from "zod";
import type { Actor } from "./auth.js";
import { WorkflowError } from "./errors.js";
import { reserveQuota } from "./audit.js";
import type { SubmitReport } from "./report-service.js";
export function demoRoutes(
  store: Store,
  submit: SubmitReport,
  sign: (value: string) => string,
) {
  const router = Router();
  const demoSchema = z.enum([
    "success",
    "ambiguous",
    "fraud",
    "unrelated",
    "missing",
  ]);

  router.post(
    "/demo",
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

  return router;
}
