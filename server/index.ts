import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { resolve } from "node:path";
import express from "express";
import { cert, initializeApp, type ServiceAccount } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { z } from "zod";
import { createApp } from "./app.js";
import { gemini, geminiEmbedding } from "./agents.js";
import { FirestoreStore, LocalStore } from "./store.js";

const config = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    SESSION_SECRET: z.string().min(32).optional(),
    FIREBASE_SERVICE_ACCOUNT: z.string().optional(),
    FIREBASE_WEB_CONFIG: z.string().optional(),
    GEMINI_API_KEY: z.string().optional(),
    GEMINI_MODEL: z
      .string()
      .regex(/^[a-z0-9.-]+$/)
      .default("gemini-3.1-flash-lite"),
    GEMINI_DAILY_LIMIT: z.coerce.number().int().min(0).max(100).default(12),
    DEMO_AI: z.enum(["true", "false"]).default("false"),
    MATCH_THRESHOLD: z.coerce.number().min(30).max(99).default(65),
    NODE_ENV: z.string().optional(),
  })
  .parse(process.env);
const production = config.NODE_ENV === "production";
if (
  production &&
  (!config.SESSION_SECRET ||
    !config.FIREBASE_SERVICE_ACCOUNT ||
    !config.FIREBASE_WEB_CONFIG)
)
  throw new Error("Production requires Firebase and a stable session secret.");
const firebase = config.FIREBASE_SERVICE_ACCOUNT
  ? initializeApp({
      credential: cert(
        JSON.parse(config.FIREBASE_SERVICE_ACCOUNT) as ServiceAccount,
      ),
    })
  : undefined;
const webConfig = config.FIREBASE_WEB_CONFIG
  ? z
      .object({
        apiKey: z.string().min(1),
        projectId: z.string().min(1),
        appId: z.string().min(1),
        authDomain: z.string().min(1),
      })
      .parse(JSON.parse(config.FIREBASE_WEB_CONFIG))
  : undefined;
const localPath = process.env.LOCAL_DATABASE || ".data/workspaces.json";
function localSecret() {
  const path = localPath + ".key";
  mkdirSync(dirname(path), { recursive: true });
  try {
    writeFileSync(path, randomBytes(48).toString("hex"), {
      flag: "wx",
      mode: 0o600,
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  return readFileSync(path, "utf8");
}
const store = firebase
  ? new FirestoreStore(getFirestore(firebase))
  : new LocalStore(localPath);
const { app, orchestrator } = createApp({
  store,
  key: config.SESSION_SECRET ?? localSecret(),
  verify: firebase
    ? async (token) => {
        const user = await getAuth(firebase).verifyIdToken(token, true);
        if (!user.email_verified)
          throw new Error("Email verification required");
        return user.uid;
      }
    : undefined,
  provider: config.GEMINI_API_KEY
    ? gemini(config.GEMINI_API_KEY, config.GEMINI_MODEL)
    : undefined,
  embed: config.GEMINI_API_KEY
    ? geminiEmbedding(config.GEMINI_API_KEY)
    : undefined,
  demoAi: config.DEMO_AI === "true",
  aiLimit: config.GEMINI_DAILY_LIMIT,
  threshold: config.MATCH_THRESHOLD,
  firebase: webConfig,
  trustProxy: production,
});
app.use(express.static(resolve("dist")));
app.get(/.*/, (_req, res) => res.sendFile(resolve("dist/index.html")));
const tick = () =>
  void orchestrator
    .tick()
    .catch(() => console.error("Workflow sweep unavailable"));
setInterval(tick, 15000).unref();
tick();
app.listen(config.PORT, production ? "0.0.0.0" : "127.0.0.1", () =>
  console.log("TraceBack AI listening on port " + config.PORT),
);
