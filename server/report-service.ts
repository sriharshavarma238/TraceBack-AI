import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { Actor } from "./auth.js";
import { digest, type Input, type State } from "./domain.js";
import { WorkflowError } from "./errors.js";
import type { Store } from "./store.js";
import type { Orchestrator } from "./orchestrator.js";
async function safeImage(data: string) {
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

export type SubmitReport = (
  actor: Actor,
  input: Input,
  requestId: string,
) => Promise<string>;
export function createReportSubmission(
  store: Store,
  orchestrator: Pick<Orchestrator, "process">,
  sign: (value: string) => string,
  key: string,
  demoAi: boolean,
): SubmitReport {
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
        consent: aiConsent && (!who.demo || (who.synthetic === true && demoAi)),
        semanticConsent:
          semanticConsent && (!who.demo || (who.synthetic === true && demoAi)),
      };
      state.requests[requestKey] = id;
      (state.requestFingerprints ??= {})[requestKey] = fingerprint;
      return id;
    });
    await orchestrator.process(who.scope, id);
    return id;
  }

  return submit;
}
