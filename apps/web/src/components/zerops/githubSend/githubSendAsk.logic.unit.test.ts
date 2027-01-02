import { expect, it } from "vite-plus/test";

import type { GitMirrorApps } from "~/zerops/useGitMirrorApps";
import { GITHUB_SEND_HELD, githubSendAskState } from "./githubSendAsk.logic";

const HEAD = "a".repeat(40);
const PULL = "https://github.com/acme/shop/pull/412";
const READY: GitMirrorApps = { kind: "ready", apps: [], installations: [] };

/** An open ask, nothing pressed, the change still at the asked commit, one account offered. */
const open: Parameters<typeof githubSendAskState>[0] = {
  state: "open",
  url: null,
  declining: false,
  answerRefused: null,
  send: null,
  sendRefused: null,
  press: null,
  headNow: HEAD,
  askedHead: HEAD,
  held: null,
  apps: READY,
  accounts: 1,
  change: 13,
  mateName: "Juno",
  by: null,
  at: null,
};

// witness: apps/web/src/components/zerops/githubSend/githubSendAsk.logic.ts | if (input.headNow !== undefined && input.headNow !== input.askedHead) → if (false)
it("GH-SENDCARD: The send card waits with its press while the change stands at the asked commit, says it sends while this press or HQ's send runs, links the pull request once HQ's send is done, keeps the press with the refusal under it when the send failed, offers no press where the change moved on or this person may not send, says no account is there where the apps reach none, and reads GitHub before it offers one; breaks: a person sends an older version than the one shown, or presses where only an Owner or Admin can", () => {
  const rows: ReadonlyArray<readonly [Partial<typeof open>, unknown]> = [
    [{}, { face: "waiting", state: { kind: "waiting" }, refusal: null }],
    [{ apps: null }, { face: "reading", state: { kind: "waiting" } }],
    [{ accounts: 0 }, { face: "noAccount", state: { kind: "othersToAnswer" } }],
    [
      { press: { kind: "working" } },
      { face: "sending", state: { kind: "working", pressed: "main" } },
    ],
    [{ send: { state: "running" } }, { face: "sending" }],
    [
      { send: { state: "done", pullRequest: { number: 412, url: PULL } } },
      { face: "done", pullRequest: { number: 412, url: PULL } },
    ],
    [
      { send: { state: "failed" }, sendRefused: "That branch already holds other work." },
      {
        face: "failed",
        state: { kind: "waiting" },
        refusal: "That branch already holds other work.",
      },
    ],
    [
      { press: { kind: "refused", words: "The change moved on." } },
      { face: "failed", refusal: "The change moved on." },
    ],
    [{ headNow: "b".repeat(40) }, { face: "movedOn", state: { kind: "othersToAnswer" } }],
    [{ headNow: undefined }, { face: "waiting" }],
    [{ held: GITHUB_SEND_HELD }, { face: "held", state: { words: GITHUB_SEND_HELD } }],
    [{ declining: true }, { state: { kind: "working", pressed: "notNow" } }],
    [
      { state: "sent", url: PULL },
      { face: "done", pullRequest: { number: 412, url: PULL } },
    ],
    [{ state: "declined" }, { face: "notNow", state: { kind: "notNow" } }],
    [{ state: "closed" }, { face: "replaced", state: { kind: "replaced" } }],
  ];
  for (const [change, card] of rows)
    expect(githubSendAskState({ ...open, ...change })).toMatchObject(card as object);
});
