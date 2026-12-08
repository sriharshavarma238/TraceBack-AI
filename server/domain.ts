import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const categories = [
  "Backpack",
  "Electronics",
  "Keys",
  "Bottle",
  "Clothing",
  "Other",
  "Sensitive",
] as const;
export const reportInput = z.object({
  kind: z.enum(["lost", "found"]),
  name: z.string().trim().min(2).max(80),
  category: z.enum(categories),
  description: z.string().trim().min(5).max(600),
  place: z.string().trim().min(2).max(100),
  occurred: z.iso.datetime().optional(),
  point: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .optional(),
  secret: z
    .string()
    .trim()
    .min(3)
    .max(100)
    .refine((value) => normalize(value).length >= 3),
  instructions: z
    .string()
    .trim()
    .max(300)
    .default("Meet at the staffed campus lost and found desk."),
  image: z.string().max(600000).optional(),
  aiConsent: z.boolean().default(false),
  semanticConsent: z.boolean().default(false),
  brand: z.string().trim().max(70).optional(),
});
export type Input = z.infer<typeof reportInput>;
export const perceptionOutput = z.object({
  observed: z.array(z.string().min(1).max(60)).max(14),
  uncertain: z.array(z.string().max(100)).max(8),
  quality: z.enum(["usable", "limited", "unusable"]).optional(),
});
export type Evidence = z.infer<typeof perceptionOutput> & {
  mode: "gemini" | "fallback";
  reason: string;
};
export type Report = Omit<
  Input,
  "image" | "secret" | "aiConsent" | "semanticConsent"
> & {
  id: string;
  owner: string;
  created: number;
  evidence?: Evidence;
  embedding?: number[];
  job: "pending" | "done";
  attempts: number;
  nextRun: number;
  lease?: { key: string; until: number };
  closed: boolean;
  withdrawnAt?: number;
  hasPhoto?: boolean;
};
export type PrivateEvidence = {
  answer: string;
  image: string;
  consent: boolean;
  semanticConsent?: boolean;
};
export type Status =
  "challenge" | "ambiguous" | "review" | "verified" | "rejected" | "recovered";
export const transitions: Record<Status, readonly Status[]> = {
  challenge: ["verified", "review", "rejected"],
  ambiguous: ["review", "rejected"],
  review: ["verified", "rejected"],
  verified: ["recovered", "rejected"],
  rejected: [],
  recovered: [],
};
export function transition(from: Status, to: Status) {
  if (!transitions[from].includes(to)) throw new Error("Invalid transition");
  return to;
}
export type Factor = {
  label: string;
  value: number;
  weight: number;
  detail: string;
};
export type Comparison = {
  score: number;
  factors: Factor[];
  contradictions: string[];
  completeness: number;
};
export type Match = Comparison & {
  id: string;
  lost: string;
  found: string;
  status: Status;
  attempts: number;
  created: number;
  code?: { hash: string; expires: number; tries: number };
  recoveredAt?: number;
};
export type Event = {
  id: string;
  at: number;
  start: number;
  agent: string;
  status: "completed" | "fallback" | "failed";
  summary: string;
  tool: string;
  people: string[];
};
export type Notice = {
  id: string;
  owner: string;
  at: number;
  caseId: string;
  text: string;
  read: boolean;
};
export type State = {
  reports: Record<string, Report>;
  privateEvidence: Record<string, PrivateEvidence>;
  matches: Record<string, Match>;
  events: Event[];
  notices: Notice[];
  requests: Record<string, string>;
  requestFingerprints?: Record<string, string>;
  quota: { day: string; count: number };
  cache: Record<string, Evidence>;
  claims: Record<string, string>;
  expiresAt?: number;
};
export const empty = (): State => ({
  reports: {},
  privateEvidence: {},
  matches: {},
  events: [],
  notices: [],
  requests: {},
  quota: { day: "", count: 0 },
  cache: {},
  claims: {},
});
const ignored = new Set([
  "the",
  "and",
  "with",
  "near",
  "was",
  "item",
  "my",
  "has",
  "found",
  "lost",
  "this",
  "that",
]);
const colors = [
  "black",
  "white",
  "red",
  "blue",
  "green",
  "yellow",
  "pink",
  "purple",
  "orange",
  "gray",
  "grey",
  "silver",
  "brown",
];
export const normalize = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
function words(s: string) {
  return new Set(
    normalize(s)
      .split(" ")
      .filter((w) => w.length > 1 && !ignored.has(w)),
  );
}
function similarity(a: Set<string>, b: Set<string>) {
  return (
    [...a].filter((x) => b.has(x)).length /
    Math.max(1, new Set([...a, ...b]).size)
  );
}
export function distance(
  a: NonNullable<Input["point"]>,
  b: NonNullable<Input["point"]>,
) {
  const rad = Math.PI / 180;
  const n =
    Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((a.lng - b.lng) * rad) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, n)));
}
export const defaultWeights = {
  category: 12,
  description: 32,
  appearance: 25,
  place: 16,
  time: 15,
  brand: 12,
};
export type Weights = typeof defaultWeights;

function appearanceFactor(
  lost: Report,
  found: Report,
  left: Set<string>,
  right: Set<string>,
  weight: number,
): Factor | undefined {
  const lostAttributes = words(lost.evidence?.observed.join(" ") ?? "");
  const foundAttributes = words(found.evidence?.observed.join(" ") ?? "");
  if (lostAttributes.size && foundAttributes.size)
    return {
      label: "Appearance",
      value: similarity(lostAttributes, foundAttributes),
      weight,
      detail: "Shared observed markings and attributes",
    };
  if (!lostAttributes.size && !foundAttributes.size) return;
  // One photo supports a comparison against reported text at half weight.
  return {
    label: "Appearance",
    value: lostAttributes.size
      ? similarity(lostAttributes, right)
      : similarity(left, foundAttributes),
    weight: weight / 2,
    detail: "Overlap between reported details and observed photo attributes",
  };
}

function reportedColors(report: Report, all: Set<string>) {
  const title = words(report.name);
  const main = colors.filter((color) => title.has(color));
  return (main.length ? main : colors.filter((color) => all.has(color))).map(
    (color) => (color === "grey" ? "gray" : color),
  );
}

const LOCATION_RADIUS_KM = 5;
const TIME_WINDOW_HOURS = 168;
const CLOCK_TOLERANCE_HOURS = 1;
const CONTRADICTION_PENALTY = 20;

export function compare(
  lost: Report,
  found: Report,
  w: Weights = defaultWeights,
): Comparison {
  const factors: Factor[] = [];
  const contradictions: string[] = [];
  const add = (label: string, value: number, weight: number, detail: string) =>
    factors.push({ label, value, weight, detail });
  const left = words(lost.name + " " + lost.description),
    right = words(found.name + " " + found.description);
  add(
    "Category",
    Number(lost.category === found.category),
    w.category,
    "Reported item categories",
  );
  const lexical = similarity(left, right);
  const sem =
    lost.embedding && found.embedding
      ? cosine(lost.embedding, found.embedding)
      : undefined;
  add(
    "Description",
    sem === undefined ? lexical : 0.55 * lexical + 0.45 * sem,
    w.description,
    sem === undefined
      ? "Shared normalized words"
      : "Shared words and Gemini text similarity",
  );
  if (lost.brand && found.brand) {
    const brand = similarity(words(lost.brand), words(found.brand));
    add(
      "Brand and model",
      brand,
      w.brand,
      "Brand and model provided on both reports",
    );
    if (brand === 0) contradictions.push("Reported brands or models differ");
  }
  const appearance = appearanceFactor(lost, found, left, right, w.appearance);
  if (appearance) factors.push(appearance);
  const lc = reportedColors(lost, left),
    fc = reportedColors(found, right);
  if (lc.length && fc.length && !lc.some((x) => fc.includes(x)))
    contradictions.push("Reported colors differ");
  if (lost.point && found.point) {
    const km = distance(lost.point, found.point);
    add(
      "Location",
      Math.max(0, 1 - km / LOCATION_RADIUS_KM),
      w.place,
      km.toFixed(2) + " km apart",
    );
    if (km > LOCATION_RADIUS_KM)
      contradictions.push(
        `Locations are more than ${LOCATION_RADIUS_KM} km apart`,
      );
  } else
    add(
      "Location",
      similarity(words(lost.place), words(found.place)),
      w.place,
      "Shared location words",
    );
  if (lost.occurred && found.occurred) {
    const hours =
      (Date.parse(found.occurred) - Date.parse(lost.occurred)) / 3600000;
    const precedesSighting = hours < -CLOCK_TOLERANCE_HOURS;
    add(
      "Timeline",
      precedesSighting
        ? 0
        : Math.max(0, 1 - Math.abs(hours) / TIME_WINDOW_HOURS),
      w.time,
      "Found time relative to last sighting",
    );
    if (precedesSighting)
      contradictions.push("Found time precedes the last sighting");
  }
  const included = factors.reduce((sum, f) => sum + f.weight, 0);
  const completeness =
    included / Object.values(w).reduce((sum, x) => sum + x, 0);
  // Discount the weighted average when evidence types are unavailable.
  const score = Math.max(
    0,
    Math.round(
      ((100 * factors.reduce((sum, f) => sum + f.value * f.weight, 0)) /
        included) *
        (0.65 + 0.35 * completeness) -
        CONTRADICTION_PENALTY * contradictions.length,
    ),
  );
  return { score, factors, completeness, contradictions };
}
function cosine(a: number[], b: number[]) {
  if (a.length !== b.length) return undefined;
  const norm = (v: number[]) => Math.hypot(...v);
  return Math.max(
    0,
    Math.min(
      1,
      a.reduce((sum, x, i) => sum + x * b[i], 0) / (norm(a) * norm(b) || 1),
    ),
  );
}
export function handoverCode() {
  return randomInt(0, 100000000).toString().padStart(8, "0");
}
export function digest(key: string, scope: string, value: string) {
  return createHmac("sha256", key)
    .update(scope + "\0" + normalize(value))
    .digest("hex");
}
export function agrees(expected: string, actual: string) {
  if (!/^[a-f0-9]{64}$/.test(expected) || !/^[a-f0-9]{64}$/.test(actual))
    return false;
  return timingSafeEqual(
    Buffer.from(expected, "hex"),
    Buffer.from(actual, "hex"),
  );
}
