import assert from "node:assert/strict";

const origin = new URL(
  process.env.TRACEBACK_SMOKE_URL || "http://127.0.0.1:3001",
);
const requireGemini = process.argv.includes("--require-gemini");
const requireFirebase = process.argv.includes("--require-firebase");

async function api(path, token, body) {
  const response = await fetch(new URL("/api" + path, origin), {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(90000),
  });
  assert.ok(response.ok, path + " returned HTTP " + response.status);
  return response.json();
}

assert.equal((await api("/health")).ok, true);
if (requireFirebase) {
  const config = await api("/config");
  assert.ok(
    config.firebase?.projectId,
    "Firebase web configuration is missing",
  );
}

const { tokens } = await api("/demo", "", { scenario: "success" });
const { cases } = await api("/workspace", tokens.owner);
const lead = cases[0];
assert.equal(lead?.status, "challenge");
const finder = await api("/workspace", tokens.finder);
const imageMode = finder.reports[0]?.evidenceMode;
if (requireGemini) {
  assert.equal(
    imageMode,
    "gemini",
    "The synthetic image used deterministic fallback",
  );
}

const route = "/cases/" + lead.id;
assert.equal(
  (
    await api(route + "/answer", tokens.owner, {
      answer: "silver star under cap",
    })
  ).status,
  "verified",
);
const { code } = await api(route + "/code", tokens.owner, {});
assert.match(code, /^\d{8}$/);
assert.equal(
  (await api(route + "/handover", tokens.finder, { code })).status,
  "recovered",
);
console.log("Synthetic handover passed. Image processing mode:", imageMode);
