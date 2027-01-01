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
  "ask-merge": { to: "hq", press: "ask" },
  "take-back-ask": { to: "hq", press: "take-back" },
  "not-now": { to: "hq", press: "not-now" },
  "decline-ask": { to: "hq", press: "decline-ask" },
  "stop-check": { to: "hq", press: "stop" },
  "try-again": { to: "hq", press: "try-again" },
  "update-preview": { to: "hq", press: "rebuild" },
  "update-merge": { to: "hq", press: "rebuild-merge" },
  "ask-to-change": { to: "mate", sendsBack: true },
  "ask-to-fix": {
    to: "mate",
    ask: "Its check failed: tests failed. Find out why and fix it.",
    sendsBack: false,
  },
  drop: { to: "drop" },
  "open-release": { to: "release" },
  "open-live-release": { to: "live-release", tag: "t" },
  "open-review": { to: "page", url: "https://github.com/x" },
  "check-github": { to: "check-github", repo: "t" },
  "github-settings": { to: "github-settings" },
  "open-repository": { to: "open-repository", repo: REPO },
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
  const change = { hold: { reason: "tests failed" }, repo: REPO };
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
  expect(acts.map((act) => pressRoute({ act }, { hold: undefined, repo: undefined }).to)).toEqual(
    acts.map(() => "nowhere"),
  );
});

// witness: packages/client-runtime/src/zerops/work/actPresses.ts |   if (hold?.clash === true) →   if (hold?.merge === undefined)
it("WSA-FIXASK: Ask its Mate to fix it writes what went wrong: a failed check's reason, or none known, and a merge that didn't go through as the merge's; breaks: a merge GitHub refused after its check passed is sent to the Mate as a failed check", () => {
  const asked = (hold: Parameters<typeof pressRoute>[1]["hold"]) =>
    pressRoute({ act: "ask-to-fix" }, { hold, repo: undefined });
  expect([
    asked(undefined),
    asked({ reason: "Tests failed." }),
    asked({ merge: true, reason: "GitHub refused it" }),
  ]).toEqual([
    { to: "mate", ask: "Its check failed. Find out why and fix it.", sendsBack: false },
    {
      to: "mate",
      ask: "Its check failed: Tests failed. Find out why and fix it.",
      sendsBack: false,
    },
    {
      to: "mate",
      ask: "Its merge didn’t go through: GitHub refused it. Find out why and fix it.",
      sendsBack: false,
    },
  ]);
});
