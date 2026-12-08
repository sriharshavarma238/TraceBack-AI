import { createHash } from "node:crypto";
import { z } from "zod";
import {
  perceptionOutput,
  type Evidence,
  type PrivateEvidence,
  type Report,
} from "./domain.js";
import { reserveQuota } from "./audit.js";
import type { Provider, EmbeddingProvider } from "./gemini.js";
import type { Store } from "./store.js";

export class PerceptionAgent {
  private readonly running = new Map<string, Promise<Evidence>>();
  constructor(
    private store: Store,
    private provider?: Provider,
    private limit = 12,
    private embed?: EmbeddingProvider,
  ) {}
  async semantic(scope: string, report: Report, proof: PrivateEvidence) {
    if (
      !proof.semanticConsent ||
      !this.embed ||
      report.category === "Sensitive"
    )
      return;
    const text = report.category + " " + report.name + " " + report.description;
    if (
      /@|https?:|\b\d{7,}\b|\b(?:passport|address|contact|phone)\b/i.test(text)
    )
      return;
    const existing = Object.values(
      (await this.store.readCore(scope)).reports,
    ).find(
      (r) =>
        r.category === report.category &&
        r.name === report.name &&
        r.description === report.description &&
        r.embedding,
    )?.embedding;
    if (existing)
      return {
        vector: existing,
        tool: "Cached Gemini text embedding",
        status: "completed" as const,
      };
    if (
      !(await this.store.update("system", (state) =>
        reserveQuota(state, this.limit),
      ))
    )
      return { tool: "Daily AI budget exhausted", status: "fallback" as const };
    try {
      const vector = z
        .array(z.number())
        .length(128)
        .parse(await this.embed(text))
        .map((v) => Number(v.toFixed(6)));
      return {
        vector,
        tool: "Gemini text embedding",
        status: "completed" as const,
      };
    } catch {
      return { tool: "Embedding unavailable", status: "fallback" as const };
    }
  }
  async analyze(
    scope: string,
    report: Report,
    proof: PrivateEvidence,
  ): Promise<Evidence> {
    const fallback = (reason: string): Evidence => ({
      observed: [],
      uncertain: ["Appearance has not been confirmed by image analysis"],
      mode: "fallback",
      reason,
    });
    if (
      !proof.image ||
      !proof.consent ||
      report.category === "Sensitive" ||
      !this.provider
    )
      return fallback(
        !proof.image
          ? "No photo"
          : !proof.consent
            ? "Image processing not authorized"
            : report.category === "Sensitive"
              ? "Sensitive category"
              : "Gemini not configured",
      );
    const hash = createHash("sha256").update(proof.image).digest("hex");
    const existing = (await this.store.readCore(scope)).cache[hash];
    if (existing)
      return {
        ...existing,
        reason: "Reused validated Gemini image attributes",
      };
    const key = scope + ":" + hash;
    const pending = this.running.get(key);
    if (pending) {
      const result = await pending;
      return result.mode === "gemini"
        ? { ...result, reason: "Reused validated Gemini image attributes" }
        : result;
    }
    if (this.running.size >= 2) return fallback("Image processing busy");
    const run = (async () => {
      if (
        !(await this.store.update("system", (state) =>
          reserveQuota(state, this.limit),
        ))
      )
        return fallback("Daily image processing budget exhausted");
      try {
        const result = perceptionOutput.parse(
          await this.provider?.(Buffer.from(proof.image, "base64")),
        );
        const observed = [
          ...new Set(
            result.observed.map((value) => value.trim()).filter(Boolean),
          ),
        ];
        const usable = result.quality !== "unusable" && observed.length > 0;
        const evidence: Evidence = {
          ...result,
          observed: usable ? observed : [],
          mode: "gemini",
          reason: usable
            ? "Validated image attributes"
            : "Gemini could not establish visible item attributes",
        };
        await this.store.update(scope, (state) => {
          if (Object.keys(state.cache).length >= 32)
            delete state.cache[Object.keys(state.cache)[0]];
          state.cache[hash] = evidence;
        });
        return evidence;
      } catch (error) {
        return fallback(
          error instanceof Error && error.message === "quota"
            ? "Provider quota exhausted"
            : "Image analysis unavailable",
        );
      }
    })();
    this.running.set(key, run);
    try {
      return await run;
    } finally {
      this.running.delete(key);
    }
  }
}
