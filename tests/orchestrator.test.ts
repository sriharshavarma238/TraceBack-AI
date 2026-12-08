import { expect, test, vi } from "vitest";
import { MatchingAgent, InvestigationAgent } from "../server/matching.js";
import { Orchestrator } from "../server/orchestrator.js";
import { PerceptionAgent } from "../server/perception.js";
import { LocalStore } from "../server/store.js";

test("a failed job backs off, then the sweep retries it exactly once", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const store = new LocalStore();
    await store.update("campus", (state) => {
      state.reports.test = {
        id: "test",
        owner: "owner",
        kind: "lost",
        name: "Library keys",
        category: "Keys",
        description: "A key ring with a blue clip",
        place: "Library",
        instructions: "Staffed desk",
        created: Date.now(),
        job: "pending",
        attempts: 0,
        nextRun: 0,
        closed: false,
      };
      state.privateEvidence.test = {
        answer: "synthetic",
        image: "",
        consent: false,
      };
    });
    const photo = vi
      .spyOn(store, "photo")
      .mockRejectedValueOnce(new Error("Temporary store failure"));
    const workflow = new Orchestrator(
      store,
      new PerceptionAgent(store),
      new MatchingAgent(),
      new InvestigationAgent(),
    );
    await workflow.process("campus", "test");
    let state = await store.read("campus");
    expect(state.reports.test).toMatchObject({
      job: "pending",
      attempts: 1,
      nextRun: Date.now() + 2000,
    });
    expect(state.events.map((event) => event.status)).toEqual(["failed"]);
    await workflow.tick();
    expect(photo).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 2000);
    await Promise.all([workflow.tick(), workflow.process("campus", "test")]);
    state = await store.read("campus");
    expect(photo).toHaveBeenCalledTimes(2);
    expect(state.reports.test).toMatchObject({ job: "done", attempts: 2 });
    expect(state.events.map((event) => event.status)).toEqual([
      "failed",
      "fallback",
      "completed",
    ]);
  } finally {
    vi.useRealTimers();
  }
});
