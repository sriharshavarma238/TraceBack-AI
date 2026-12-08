import { describe, expect, it } from "vitest";
import {
  compare,
  digest,
  distance,
  empty,
  perceptionOutput,
  reportInput,
  transition,
  type Match,
  type Report,
} from "../server/domain.js";
import { reserveQuota } from "../server/audit.js";
import { RecoveryAgent } from "../server/recovery.js";
import { MatchingAgent, InvestigationAgent } from "../server/matching.js";

const report = (
  id: string,
  kind: Report["kind"],
  extra: Partial<Report> = {},
): Report => ({
  id,
  owner: id,
  kind,
  name: "Blue trail bottle",
  category: "Bottle",
  description: "Steel trail bottle with white circle",
  place: "Library study desks",
  instructions: "Staffed desk",
  created: Date.now(),
  job: "done",
  attempts: 1,
  nextRun: 0,
  closed: false,
  ...extra,
});
describe("evidence scoring", () => {
  it("counts conflicting one-sided image evidence as observed rather than missing", () => {
    const lost = report("lost", "lost");
    const found = report("found", "found");
    const result = compare(lost, {
      ...found,
      evidence: {
        observed: ["ceramic teapot"],
        uncertain: [],
        mode: "gemini",
        reason: "test",
      },
    });
    expect(result.factors).toContainEqual(
      expect.objectContaining({ label: "Appearance", value: 0 }),
    );
    expect(result.score).toBeLessThan(compare(lost, found).score);
  });
  it("calculates geographic distance in km", () => {
    expect(distance({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(
      111.195,
      2,
    );
    expect(distance({ lat: 16, lng: 77 }, { lat: 16, lng: 77 })).toBe(0);
  });
  it("normalizes missing evidence and penalizes location, color and time contradictions", () => {
    const lost = report("l", "lost", {
      occurred: "2026-12-07T12:00:00Z",
      point: { lat: 0, lng: 0 },
    });
    const same = report("f", "found", {
      occurred: "2026-12-07T13:00:00Z",
      point: { lat: 0, lng: 0 },
    });
    const good = compare(lost, same);
    expect(good.score).toBeGreaterThan(80);
    expect(good.completeness).toBeCloseTo(75 / 112);
    expect(compare(lost, report("other", "found")).score).toBeLessThan(
      good.score,
    );
    const bad = compare(lost, {
      ...same,
      name: "Red trail bottle",
      occurred: "2026-12-06T12:00:00Z",
      point: { lat: 0, lng: 1 },
    });
    expect(bad.score).toBeLessThan(good.score);
    expect(bad.contradictions).toHaveLength(3);
  });
  it("ranks plausible reports and requires review for contradictory evidence", () => {
    const state = empty(),
      lost = report("l", "lost");
    state.reports = {
      best: report("best", "found"),
      weak: report("weak", "found", {
        name: "Red trail bottle",
        place: "Pavilion",
      }),
      skip: report("skip", "found", { category: "Keys" }),
    };
    const leads = new MatchingAgent().rank(lost, state);
    expect(leads.map((c) => c.found.id)).toEqual(["best", "weak"]);
    expect(new InvestigationAgent().decide(leads[0])).toBe("challenge");
    expect(new InvestigationAgent().decide(leads[1])).toBe("ambiguous");
  });
});
it("rejects malformed evidence, coordinates and workflow transitions", () => {
  expect(
    perceptionOutput.safeParse({ observed: [23], uncertain: [] }).success,
  ).toBe(false);
  expect(
    reportInput.safeParse({
      ...report("l", "lost"),
      secret: "silver star",
      point: { lat: 95, lng: 0 },
    }).success,
  ).toBe(false);
  expect(() => transition("challenge", "recovered")).toThrow();
});
it("resets the daily provider quota", () => {
  const state = empty();
  expect(reserveQuota(state, 1, 0)).toBe(true);
  expect(reserveQuota(state, 1, 1)).toBe(false);
  expect(reserveQuota(state, 1, 86400000)).toBe(true);
});
it("rejects an expired code and closes both reports on a later valid code", () => {
  const state = empty(),
    key = "test-key",
    recovery = new RecoveryAgent(key);
  state.reports = { l: report("l", "lost"), f: report("f", "found") };
  const match: Match = {
    ...compare(state.reports.l, state.reports.f),
    id: "lf",
    lost: "l",
    found: "f",
    status: "verified",
    attempts: 1,
    created: 0,
    code: { hash: digest(key, "lf", "12345678"), expires: 100, tries: 0 },
  };
  expect(recovery.confirm(state, match, "f", "12345678", 100)).toBe(false);
  const next = recovery.issue(state, match, "l", 100);
  expect(recovery.confirm(state, match, "f", next, 101)).toBe(true);
  expect(recovery.confirm(state, match, "f", next, 102)).toBe(false);
  expect(state.reports.l.closed && state.reports.f.closed).toBe(true);
});
