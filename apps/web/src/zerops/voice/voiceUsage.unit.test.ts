import { describe, expect, it } from "vite-plus/test";

import type { HqVoiceUsageRow } from "@t3tools/shared/hqVoice";

import { splitCalls, sumCalls, voiceMonth, type VoiceCalls, whoPaid } from "./voiceUsage.logic";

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

  // witness: apps/web/src/zerops/voice/voiceUsage.logic.ts | usd: sum.voiceUsd + sum.modelUsd → usd: sum.voiceUsd
  it("VW-SUM: What a call cost adds the voice and the model's requests", () => {
    const sum = sumCalls(rows);
    expect(sum).toMatchObject({ minutes: 50, calls: 3, tokens: 180_000 });
    expect(sum.usd).toBeCloseTo(2.8);
  });

  // witness: apps/web/src/zerops/voice/voiceUsage.logic.ts | b.sum.usd - a.sum.usd → a.sum.usd - b.sum.usd
  it("VW-SPLIT: The calls split one way at a time, the dearest first, and keeps what is in no project", () => {
    expect(splitCalls(rows, "project").map(({ name }) => name)).toEqual(["Shop", "No project"]);
    expect(splitCalls(rows, "person").map(({ name }) => name)).toEqual(["Eva", "Jana"]);
    expect(splitCalls(rows, "mate")[0]).toMatchObject({ name: "Iris", of: "Shop" });
  });

  // witness: apps/web/src/zerops/voice/voiceUsage.logic.ts | mate: row.projectId ?? `chief:${row.userId}`, → mate: row.mate ?? A_CHIEF,
  it("VW-IDS: Two Mates of one name stay two, each under its own id", () => {
    const { calls } = voiceMonth(month([row({}), row({ projectId: "p-2" })]), names);
    expect(splitCalls(calls, "mate").map(({ key, name }) => [key, name])).toEqual([
      ["p-1", "Nova"],
      ["p-2", "Nova"],
    ]);
  });

  // witness: apps/web/src/zerops/voice/voiceUsage.logic.ts | const counted = everyone ? shared : rows; → const counted = rows;
  it("VW-BILLS: An admin's figures are the organization's bill, their own key beside it; a member's are their own calls by who paid", () => {
    const rows = [row({ userId: "eva" }), row({}), row({ payer: "own", voiceUsd: 3 })];
    const admin = voiceMonth({ ...month(rows), whole: true }, names);
    expect(sumCalls(admin.calls).usd).toBe(2);
    expect(admin.organization).toBeUndefined();
    expect(sumCalls(admin.besides).usd).toBe(3);
    const member = voiceMonth(month(rows.slice(1)), names);
    expect(member.besides).toEqual([]);
    expect(whoPaid(member.calls, member.organization ?? "").map(paid)).toEqual([
      ["Leaf", 1],
      ["You", 3],
    ]);
  });

  // witness: apps/web/src/zerops/voice/voiceUsage.logic.ts | return sum.calls === 0 ? [] : [{ name, → return [{ name,
  it("VW-DAYPAID: Who paid is said of the calls shown, so a day's payers are that day's alone", () => {
    const { calls } = voiceMonth(
      month([row({}), row({ payer: "own", day: "2026-12-19", voiceUsd: 3 })]),
      names,
    );
    const on = (day: string) =>
      whoPaid(
        calls.filter((call) => call.day === day),
        "Leaf",
      ).map(paid);
    expect(on("2026-12-18")).toEqual([["Leaf", 1]]);
    expect(on("2026-12-19")).toEqual([["You", 3]]);
  });
});

const paid = ({ name, usd }: { readonly name: string; readonly usd: number }) => [name, usd];
const names = { organization: "Leaf", person: (userId: string) => userId };
const month = (rows: ReadonlyArray<HqVoiceUsageRow>) => ({ whole: false, rows });
const row = (more: Partial<HqVoiceUsageRow>): HqVoiceUsageRow => ({
  day: "2026-12-18",
  userId: "jana",
  projectId: "p-1",
  mate: "Nova",
  chief: false,
  appId: "a-1",
  appName: "Shop",
  payer: "organisation",
  seconds: 600,
  calls: 1,
  voiceUsd: 1,
  modelUsd: 0,
  tokensIn: 10,
  tokensCached: 0,
  tokensWritten: 0,
  tokensOut: 1,
  unfinished: 0,
  ...more,
});
