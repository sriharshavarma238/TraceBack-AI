import { randomUUID } from "node:crypto";
import request from "supertest";
import sharp from "sharp";
import { beforeAll, expect, it, vi } from "vitest";
import { createApp } from "../server/app.js";
import { LocalStore } from "../server/store.js";
import type { Provider } from "../server/gemini.js";

it("returns a sanitized not-found response for unknown case identifiers", async () => {
  const { post } = setup();
  for (const id of ["missing-case", "toString"]) {
    const response = await post(`/cases/${id}/code`, {}, "owner").expect(404);
    expect(response.body).toEqual({ error: "Case unavailable." });
  }
});

it("reuses validated visual attributes and restricts photo access", async () => {
  const provider = vi.fn(async () => ({
    observed: ["steel bottle", "white circle"],
    uncertain: ["brand"],
  }));
  const { get, file } = setup(provider);
  const { body: found } = await file("found", "finder", {
    aiConsent: true,
  }).expect(201);
  await file("lost", "owner", { aiConsent: true, image: photo }).expect(201);
  await get("/reports/" + found.id + "/photo", "finder")
    .expect("Content-Type", /jpeg/)
    .expect(200);
  await get("/reports/" + found.id + "/photo", "owner").expect(404);
  const { body } = await get("/workspace", "owner").expect(200);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(body.reports[0].evidenceMode).toBe("gemini");
  expect(body.cases[0].factors).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ label: "Appearance", value: 1 }),
    ]),
  );
});

it("rejects conflicting retries and excludes withdrawn reports from future matching", async () => {
  const { file, get, post } = setup();
  const key = randomUUID();
  const {
    body: { id },
  } = await file("lost", "owner", {}, key).expect(201);
  await file(
    "lost",
    "owner",
    { description: "A changed submission" },
    key,
  ).expect(409);
  await post("/reports/" + id + "/withdraw", {}, "finder").expect(404);
  await post("/reports/" + id + "/withdraw", {}).expect(204);
  await post("/reports/" + id + "/withdraw", {}).expect(204);
  await file("found", "finder").expect(201);
  const { body } = await get("/workspace").expect(200);
  expect(body.reports[0].withdrawnAt).toBeGreaterThan(0);
  expect(body.cases).toEqual([]);
});

it("isolates bulk notification updates and allows only one concurrent handover", async () => {
  const { file, get, post } = setup();
  const {
    body: { id },
  } = await file("lost", "owner").expect(201);
  await file("found", "finder").expect(201);
  await post("/reports/" + id + "/withdraw", {}).expect(409);
  const {
    body: {
      cases: [match],
    },
  } = await get("/workspace").expect(200);
  const path = "/cases/" + match.id;
  await post(path + "/answer", { answer: "silver star under cap" }).expect(200);
  await post("/notices/read-all", {}).expect(204);
  expect(
    (await get("/workspace")).body.notices.every(
      (n: { read: boolean }) => n.read,
    ),
  ).toBe(true);
  expect(
    (await get("/workspace", "finder")).body.notices.some(
      (n: { read: boolean }) => !n.read,
    ),
  ).toBe(true);
  const {
    body: { code },
  } = await post(path + "/code", {}).expect(200);
  const results = await Promise.all([
    post(path + "/handover", { code }, "finder"),
    post(path + "/handover", { code }, "finder"),
  ]);
  expect(results.map((response) => response.status).sort()).toEqual([200, 422]);
  expect((await get("/workspace")).body.cases[0].recoveredAt).toBeGreaterThan(
    0,
  );
});

it("preserves the verification budget across duplicate claimant reports", async () => {
  const { file, get, post } = setup();
  await file("lost", "owner").expect(201);
  await file("lost", "owner").expect(201);
  await file("found", "finder").expect(201);
  const {
    body: {
      cases: [first, second],
    },
  } = await get("/workspace").expect(200);
  for (let i = 0; i < 3; i++)
    await post("/cases/" + first.id + "/answer", {
      answer: "incorrect marking",
    }).expect(200);
  const { body } = await get("/workspace").expect(200);
  expect(
    body.cases.find((item: { id: string }) => item.id === second.id)
      .automaticAttemptsLeft,
  ).toBe(0);
  const attempt = await post("/cases/" + second.id + "/answer", {
    answer: "silver star under cap",
  }).expect(200);
  expect(attempt.body.status).toBe("review");
});

it("shows honest no-match and missing-evidence demo states", async () => {
  const { post, get } = setup();
  const {
    body: { tokens: unrelated },
  } = await post("/demo", { scenario: "unrelated" }).expect(201);
  expect((await get("/workspace", unrelated.owner)).body.cases).toEqual([]);
  const {
    body: { tokens: missing },
  } = await post("/demo", { scenario: "missing" }).expect(201);
  const {
    body: {
      cases: [lead],
    },
  } = await get("/workspace", missing.owner).expect(200);
  expect(lead.completeness).toBeLessThan(0.65);
  expect(
    lead.factors.map((factor: { label: string }) => factor.label),
  ).not.toContain("Timeline");
});

const setup = (provider?: Provider, aiLimit?: number) => {
  const store = new LocalStore();
  const { app } = createApp({
    store,
    key: "key for integration tests",
    verify: async (token) => {
      if (!["owner", "finder", "other"].includes(token)) throw new Error();
      return token;
    },
    provider,
    aiLimit,
  });
  const client = request(app);
  const get = (path: string, token = "owner") =>
    client.get("/api" + path).set("Authorization", "Bearer " + token);
  const post = (path: string, body: object, token = "owner") =>
    client
      .post("/api" + path)
      .set("Authorization", "Bearer " + token)
      .send(body);
  const file = (
    kind: string,
    token: string,
    data: object = {},
    id = randomUUID(),
  ) =>
    post(
      "/reports",
      {
        kind,
        name: "Blue trail bottle",
        category: "Bottle",
        description: "Steel bottle with a white circle",
        place: "Library study desks",
        secret: "silver star under cap",
        image: kind === "found" ? photo : undefined,
        ...data,
      },
      token,
    ).set("Idempotency-Key", id);
  return { get, post, file, client };
};
let photo: string;
beforeAll(async () => {
  photo =
    "data:image/jpeg;base64," +
    (
      await sharp({
        create: { width: 50, height: 50, channels: 3, background: "#cccccc" },
      })
        .jpeg()
        .toBuffer()
    ).toString("base64");
});

it.each(["lost", "found"])(
  "processes both arrival orders, starting with %s, and completes secure recovery",
  async (first) => {
    const { get, post, file } = setup();
    for (const kind of [first, first === "lost" ? "found" : "lost"])
      await file(kind, kind === "lost" ? "owner" : "finder").expect(201);
    const { body } = await get("/workspace").expect(200);
    const c = body.cases[0];
    expect(c.status).toBe("challenge");
    expect(body.notices).toHaveLength(1);
    expect(JSON.stringify(body)).not.toContain("silver star");
    expect(body.events.map((e: { agent: string }) => e.agent)).toContain(
      "Investigation",
    );
    await post(
      "/cases/" + c.id + "/answer",
      { answer: "silver star under cap" },
      "other",
    ).expect(404);
    await post("/cases/" + c.id + "/answer", {
      answer: " Silver STAR under cap! ",
    }).expect(200, { status: "verified" });
    const {
      body: { code },
    } = await post("/cases/" + c.id + "/code", {}).expect(200);
    await post("/cases/" + c.id + "/code", {}).expect(409);
    await post("/cases/" + c.id + "/handover", { code }, "owner").expect(422);
    await post("/cases/" + c.id + "/handover", { code }, "finder").expect(200, {
      status: "recovered",
    });
    await post("/cases/" + c.id + "/handover", { code }, "finder").expect(422);
    expect((await get("/workspace")).body.reports[0].closed).toBe(true);
  },
);
it("deduplicates concurrent reports, validates photos, and isolates sessions", async () => {
  const { get, post, file, client } = setup();
  const a = await post("/demo", {}),
    b = await post("/demo", {});
  const token = a.body.tokens.owner,
    id = randomUUID();
  await client.get("/api/workspace").expect(401);
  await file("found", a.body.tokens.finder, {
    image: "data:image/jpeg;base64,AAAA",
  }).expect(400);
  const results = await Promise.all([
    file("lost", token, {}, id),
    file("lost", token, {}, id),
  ]);
  expect(results[0].body.id).toBe(results[1].body.id);
  expect((await get("/workspace", token)).body.reports).toHaveLength(1);
  expect(
    (await get("/workspace", b.body.tokens.owner)).body.reports,
  ).toHaveLength(0);
  expect((await get("/workspace", "owner")).body.reports).toHaveLength(0);
});
it("records provider failure, preserves fallback matching and enforces quota", async () => {
  const provider = vi.fn(async () => {
    throw new Error("provider");
  });
  const { get, file } = setup(provider, 1);
  await file("found", "finder", { aiConsent: true }).expect(201);
  await file("lost", "owner", { aiConsent: true, image: photo }).expect(201);
  expect(provider).toHaveBeenCalledTimes(1);
  const { body } = await get("/workspace");
  expect(body.cases).toHaveLength(1);
  expect(
    body.events.some(
      (e: { status: string; summary: string }) =>
        e.status === "fallback" && e.summary.includes("budget"),
    ),
  ).toBe(true);
});
it("requires human review for ambiguous leads and repeated incorrect claims", async () => {
  const { get, post } = setup();
  for (const scenario of ["ambiguous", "fraud"]) {
    const {
      body: { tokens },
    } = await post("/demo", { scenario }).expect(201);
    const {
      body: {
        cases: [c],
      },
    } = await get("/workspace", tokens.owner);
    expect(c.status).toBe(scenario === "ambiguous" ? "ambiguous" : "challenge");
    for (let i = 0; i < (scenario === "fraud" ? 3 : 1); i++)
      await post(
        "/cases/" + c.id + "/answer",
        { answer: "gold crescent" },
        tokens.owner,
      ).expect(200);
    await post(
      "/cases/" + c.id + "/review",
      { approve: false },
      tokens.finder,
    ).expect(200, { status: "rejected" });
  }
});
