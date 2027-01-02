import { expect, it } from "vite-plus/test";

import type { GitMirrorApps } from "~/zerops/useGitMirrorApps";
import { GITHUB_SEND_HELD, githubSendAskState } from "./githubSendAsk.logic";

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
  changeState: "open",
  adding: false,
  held: null,
  apps: READY,
  accounts: 1,
  change: 13,
  mateName: "Juno",
  by: null,
  at: null,
};

// witness: apps/web/src/components/zerops/githubSend/githubSendAsk.logic.ts | if (input.changeState === "merged" || input.changeState === "closed") → if (false)
it("GH-SENDCARD: The send card waits with its press while the change is open, whatever commits it gained since the ask, says it sends while this press or HQ's send runs, links the pull request once HQ's send is done, keeps the press with the refusal under it when the send failed, offers no press once the change was merged or closed or where this person may not send, holds the picker's own step that adds a GitHub account where none is added or the person asks to add one, and reads GitHub before it offers any; breaks: a person presses for a change that is gone, or where only an Owner or Admin can, or finds no way to add an account", () => {
  const rows: ReadonlyArray<readonly [Partial<typeof open>, unknown]> = [
    [{}, { face: "waiting", state: { kind: "waiting" }, refusal: null }],
    [{ apps: null }, { face: "reading", state: { kind: "waiting" } }],
    [{ accounts: 0 }, { face: "account", state: { kind: "waiting" } }],
    [{ adding: true }, { face: "account" }],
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
    [{ changeState: "merged" }, { face: "ended", state: { kind: "othersToAnswer" } }],
    [{ changeState: "closed" }, { face: "ended" }],
    [{ changeState: undefined }, { face: "waiting" }],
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
