import type { MateAttentionRead } from "@t3tools/client-runtime/data";
import { EnvironmentId, ThreadId, TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { resultsToTell, type ResultsTold } from "~/zerops/mateAttentionLinks";

const environmentId = EnvironmentId.make("env");
const main = ThreadId.make("main");
const visited = { "env:main": "2026-12-03T09:00:00.000Z" };
const counted = (unseen: number | null): Readonly<Record<string, MateAttentionRead>> => ({
  ada: {
    live: true,
    unseen,
    attention: {
      source: { environmentId, epoch: 1, incarnation: "run", revision: 4 },
      mainThreadId: main,
      lastThreadId: main,
      working: 0,
      waiting: 0,
      results: [
        { threadId: main, turnId: TurnId.make("turn-1"), completedAt: "2026-12-03T08:00:00.000Z" },
      ],
      questions: [],
      truncated: false,
    },
  },
});
const NOTHING: ResultsTold = new Map();
const TOLD = [{ projectId: "ada", ids: ["turn-1"] }];

// witness: apps/web/src/zerops/mateAttentionLinks.ts | if (!live) return { tell: [], told: NOTHING_TOLD }; → if (!live) return { tell: [], told };
it("CDS-SEENTOLDAGAIN: What the person saw is told HQ once while its link holds, and told again on the next link while HQ still counts it; breaks: the blue dot stays on a result they read, since the link broke under the word", () => {
  const first = resultsToTell(NOTHING, true, counted(1), visited);
  expect(first.tell).toEqual(TOLD);
  const held = resultsToTell(first.told, true, counted(1), visited);
  expect(held.tell).toEqual([]);
  const away = resultsToTell(held.told, false, counted(1), visited);
  expect(resultsToTell(away.told, true, counted(1), visited).tell).toEqual(TOLD);
});

// witness: apps/web/src/zerops/mateAttentionLinks.ts | read.unseen === null || read.unseen === 0 → read.unseen === null
it("CDS-SEENUNCOUNTED: Nothing is told while the link is away, nor of a Mate where HQ counts nothing unseen; breaks: every reconnect asks HQ to read each Mate of the organization", () => {
  expect(resultsToTell(NOTHING, false, counted(1), visited).tell).toEqual([]);
  expect(resultsToTell(NOTHING, true, counted(0), visited).tell).toEqual([]);
  expect(resultsToTell(NOTHING, true, counted(null), visited).tell).toEqual([]);
});
