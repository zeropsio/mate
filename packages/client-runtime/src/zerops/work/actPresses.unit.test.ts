import { expect, it } from "vite-plus/test";

import { pressRoute } from "./actPresses.ts";
import type { ProcessAct } from "./processSteps.ts";

const REPO = "krls2020/shop";

/** Every act, and what its press does on a change whose check failed and whose repository is known. */
const DOES: { readonly [Act in ProcessAct]: unknown } = {
  "accept-draft": { to: "hq", press: "accept" },
  "accept-merge": { to: "hq", press: "accept-merge" },
  "force-merge": { to: "hq", press: "force-merge" },
  merge: { to: "hq", press: "merge" },
  "stop-check": { to: "hq", press: "stop" },
  "try-again": { to: "hq", press: "try-again" },
  "update-preview": { to: "hq", press: "rebuild" },
  "update-merge": { to: "hq", press: "rebuild-merge" },
  "ask-to-change": { to: "mate", sendsBack: true },
  "ask-to-fix": { to: "mate", failedCheck: { reason: "tests failed" }, sendsBack: false },
  drop: { to: "drop" },
  "open-release": { to: "release" },
  "open-live-release": { to: "live-release", tag: "t" },
  "open-review": { to: "page", url: "https://github.com/x" },
  "check-github": { to: "check-github", repo: "t" },
  "reconnect-github": { to: "reconnect-github", repo: REPO },
  "disconnect-github": { to: "disconnect-github", repo: REPO },
  "unarchive-github": { to: "unarchive-github", repo: REPO },
  "tell-crew": { to: "crew" },
  "open-conversation": { to: "conversation" },
  "sign-in": { to: "sign-in" },
  "what-changed": { to: "what-changed" },
  "accept-piece": { to: "nowhere" },
  release: { to: "nowhere" },
  "release-again": { to: "nowhere" },
  "run-again": { to: "nowhere" },
  "open-log": { to: "nowhere" },
  "rebuild-copy": { to: "nowhere" },
  end: { to: "nowhere" },
};

// witness: packages/client-runtime/src/zerops/work/actPresses.ts |   "force-merge": "force-merge", →   "force-merge": "merge",
it("WSA-ONEPRESS: A press of a change does the same on its card and its page: HQ's own press for its act and never another in its place, its Mate asked with the failed check or with Send back after the message, its repository, its release or its page on GitHub; breaks: Accept on the page merges where the card's Accept says HQ no longer offers it", () => {
  const change = { reason: "tests failed", repo: REPO };
  const pressed = Object.keys(DOES).map((act) => [
    act,
    pressRoute({ act: act as ProcessAct, target: "t", url: "https://github.com/x" }, change),
  ]);
  expect(Object.fromEntries(pressed)).toEqual(DOES);
});

// witness: packages/client-runtime/src/zerops/work/actPresses.ts |       return target === undefined ? { to: "nowhere" } : { to: act, repo: target }; →       return { to: act, repo: target ?? "" };
it("WSA-NOWHERE: A press that names no release, page or repository to act on goes nowhere; breaks: Check again asks GitHub about a repository with no name", () => {
  const acts = [
    "open-live-release",
    "open-review",
    "check-github",
    "reconnect-github",
    "disconnect-github",
    "unarchive-github",
  ] as const;
  expect(acts.map((act) => pressRoute({ act }, { reason: undefined, repo: undefined }).to)).toEqual(
    acts.map(() => "nowhere"),
  );
});
