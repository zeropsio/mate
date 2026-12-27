import { describe, expect, it } from "vite-plus/test";

import { splitCalls, sumCalls, type VoiceCalls } from "./voiceUsage.logic";

const call = (more: Partial<VoiceCalls>): VoiceCalls => ({
  day: "2026-12-18",
  project: "Shop",
  mate: "Nova",
  person: "Jana",
  minutes: 10,
  calls: 1,
  voiceUsd: 0.5,
  modelUsd: 0.1,
  tokens: 60_000,
  ...more,
});

describe("what voice cost", () => {
  const rows = [
    call({}),
    call({ mate: "Iris", person: "Eva", minutes: 30, voiceUsd: 1.5 }),
    call({ project: null, mate: "Jana’s Chief Mate" }),
  ];

  it("adds the voice and the model's requests", () => {
    const sum = sumCalls(rows);
    expect(sum).toMatchObject({ minutes: 50, calls: 3, tokens: 180_000 });
    expect(sum.usd).toBeCloseTo(2.8);
  });

  it("splits one way at a time, the dearest first, and keeps what is in no project", () => {
    expect(splitCalls(rows, "project").map(({ name }) => name)).toEqual(["Shop", "No project"]);
    expect(splitCalls(rows, "person").map(({ name }) => name)).toEqual(["Eva", "Jana"]);
    expect(splitCalls(rows, "mate")[0]).toMatchObject({ name: "Iris", of: "Shop" });
  });
});
