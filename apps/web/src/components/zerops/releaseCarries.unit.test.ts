import { changesNotLive } from "@t3tools/client-runtime/zerops/projectAttention";
import { carriedWords } from "@t3tools/client-runtime/zerops/carriedWords";
import { changePressWords } from "@t3tools/client-runtime/zerops";
import { MATE_BAR_WORDS, mateBarRelease } from "@t3tools/client-runtime/zerops/mateBar";
import { mergedGateView } from "@t3tools/client-runtime/zerops/work/mergedGate";
import { expect, it } from "vite-plus/test";

import { releaseTagTip } from "./SidebarProjectReview.logic.ts";
import { nextReleaseView } from "./system/NextRelease.logic.ts";

const commits = { count: 1, atLeast: false };

// witness: packages/client-runtime/src/zerops/carriedWords.ts | if (count > 0) return countWords(count, "change"); → if (count >= 0) return countWords(count, "change");
it("MN-RELEASE-COMMITS: A release that carries commits and no change counts its commits on the card, the menu, the app bar, the Board and the next release alike; breaks: a surface invites to release 0 changes", () => {
  const gate = {
    g: "ready",
    headline: {
      label: "Ready to release v0.1.7",
      line: "1 commit merged.",
      tone: "neutral",
      moving: false,
    },
    next: "v0.1.7",
    count: 0,
    commits,
    runs: "v0.1.6",
    halves: null,
  } as const;
  const view = mergedGateView(gate, 0, "24-hour");
  const waits = mateBarRelease(gate, view, {})?.waits;
  const next = nextReleaseView({
    release: { offered: true, releasing: false, carries: 0, commits },
    ready: { count: 1, changeCount: 0, atLeast: false, stage: undefined, from: "v0.1.6" },
  });
  expect([
    carriedWords(0, commits),
    carriedWords(0, { count: 10000, atLeast: true }),
    carriedWords(2, undefined),
    carriedWords(0, undefined),
    releaseTagTip({ count: 0, commits }),
    releaseTagTip({ count: 2 }),
    view?.detail,
    waits && MATE_BAR_WORDS.releaseWaits(waits),
    next,
    changesNotLive(1, false, 0),
    changePressWords("release", { tag: "v0.1.7", carries: 0, commits }).sentence,
  ]).toEqual([
    "1 commit",
    "10000+ commits",
    "2 changes",
    null,
    "1 commit waits for production",
    "2 changes wait for production",
    "1 commit merged.",
    "1 commit ready for you to release",
    { kind: "ready", title: "1 commit ready for production", facts: [], verb: "Review release" },
    "1 commit waiting for production",
    "Puts v0.1.7 on production: 1 commit.",
  ]);
});
