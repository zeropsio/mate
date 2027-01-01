import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConversationWatchContext } from "../chat/conversationWatch";
import { MirrorAskCard } from "./mirror/MirrorAskCard";
import { mirrorAskAnswer, mirrorAskState, mirrorCopy } from "./mirror/mirrorAsk.logic.ts";

// witness: apps/web/src/components/zerops/mirror/mirrorAsk.logic.ts | connection === undefined ? !hqMirrors(remote) → connection === undefined ? remote == null
it("MN-MIRROR-CONNECTED: An ask to connect a repository to GitHub is answered only by a remote HQ keeps in step, through a working app; breaks: the agent hears the person connected it for a repository a token reaches or an app no longer does", () => {
  const url = "https://github.com/acme/shop.git";
  const answered = (remote: object | null) =>
    mirrorCopy("shop", [{ name: "shop", remote } as unknown as RepoListEntry], 0)?.url ?? null;
  expect({
    app: answered({ url, via: "app", invalidSince: null }),
    stopped: answered({ url, via: "app", invalidSince: "2026-12-20T10:00:00Z" }),
    token: answered({ url, via: "token", invalidSince: null }),
    none: answered(null),
  }).toEqual({ app: url, stopped: null, token: null, none: null });
});

// witness: apps/web/src/components/zerops/mirror/mirrorAsk.logic.ts | told: mirrorStopped(copy, input.mateName), → told: null,
it("MN-MIRROR-STOPPED: A connected repository whose mirror stands still says why under On GitHub at its address, and one in step says nothing more; breaks: the card says On GitHub while GitHub refuses every push", () => {
  const url = "https://github.com/acme/shop.git";
  const told = (facts: object) => {
    const repos = [
      { name: "shop", remote: { url, via: "app", invalidSince: null, ...facts } },
    ] as unknown as ReadonlyArray<RepoListEntry>;
    const state = mirrorAskState({
      state: "connected",
      pending: null,
      refusal: null,
      copy: mirrorCopy("shop", repos, 0),
      refused: null,
      mateName: "Ezra",
      by: null,
      at: null,
    });
    expect(state).toMatchObject({ kind: "done", words: "On GitHub at acme/shop" });
    return state.kind === "done" ? state.told : undefined;
  };
  expect(told({ pauseReason: "main_refused" })).toContain("branch rules");
  expect(told({ pauseReason: "main_diverged", divergedSince: "2026-12-12T14:47:58Z" })).toBe(
    "Paused: its main and Mate's each have commits the other doesn't. Ezra can bring them back in step with one change.",
  );
  expect(told({})).toBe(null);
});

// witness: apps/web/src/components/zerops/mirror/mirrorAsk.logic.ts | endsItself: outcome.kind === "copying", → endsItself: false,
it("MN-MIRROR-OPEN: While GitHub refuses main the card explains the wait and keeps Not now, and while main is pushed it only explains; breaks: a person puts off a push that is already under way", () => {
  for (const [pauseReason, words, notNow] of [
    ["main_refused", "branch rules", true],
    [null, "Pushing main", false],
  ] as const) {
    const url = "https://github.com/example/shop";
    const repos = [
      {
        name: "shop",
        main: { branch: "main" },
        remote: { url, via: "app", invalidSince: null, pauseReason },
        mirror: { syncedAt: null, divergedSince: null },
      },
    ] as unknown as ReadonlyArray<RepoListEntry>;
    const state = mirrorAskState({
      state: "open",
      pending: null,
      refusal: null,
      copy: mirrorCopy("shop", repos, 0),
      refused: null,
      mateName: "Mate",
      by: null,
      at: null,
    });
    const draw = (watching: boolean) =>
      renderToStaticMarkup(
        createElement(
          ConversationWatchContext.Provider,
          { value: watching },
          createElement(MirrorAskCard, {
            askId: "mirror",
            repo: "shop",
            reason: null,
            state,
            mateName: "Mate",
            remoteUrl: url,
            readerPresses: watching,
            onNotNow: () => {},
            onRetry: () => {},
          }),
        ),
      );
    const owner = draw(false);
    expect(owner).toContain(words);
    expect(owner.includes("Not now")).toBe(notNow);
    expect(owner).not.toContain("On GitHub at");
    expect(draw(true)).not.toContain("Not now");
  }
});

// witness: apps/web/src/components/zerops/mirror/mirrorAsk.logic.ts | const settled = input.state === "closed" && input.copy?.url === null; → const settled = false;
it("MN-MIRROR-CLOSED: A question the Mate put away says so beside a connection that stopped since; breaks: the card says Done over a repository GitHub no longer gets", () => {
  const remote = { url: "https://github.com/acme/shop.git", via: "app", invalidSince: null };
  const closed = (word: string) =>
    mirrorAskState({
      state: "closed",
      pending: null,
      refusal: null,
      copy: mirrorCopy(
        "shop",
        [
          {
            name: "shop",
            main: { branch: "main" },
            remote,
            mirror: { syncedAt: "2026-12-20T10:00:00Z", divergedSince: null },
            connection: { stands: { word, label: "GitHub", line: word }, turn: "nobody" },
          } as unknown as RepoListEntry,
        ],
        0,
      ),
      refused: null,
      mateName: "Ezra",
      by: null,
      at: null,
    });
  expect(closed("suspended")).toEqual({
    kind: "replaced",
    words: "Ezra isn't waiting on this any more.",
  });
  expect(closed("in_step")).toMatchObject({ kind: "done", words: "On GitHub at acme/shop" });
});

// witness: apps/web/src/components/zerops/mirror/mirrorAsk.logic.ts | (copy.url === null || outcome.kind === "copying" || → (copy.url === null ||
it("MN-MIRROR-ANSWER: An open ask settles only once HQ says main is on GitHub or paused, and a refused or stopped connection keeps it open with the reason; breaks: the card says On GitHub before a line of code is there", () => {
  const url = "https://github.com/example/shop";
  const capabilities = { originOnAsk: false } as Parameters<typeof mirrorAskAnswer>[2];
  const seen = (word: string, remote: object | null = { url, via: "app", invalidSince: null }) => {
    const repos = [
      {
        name: "shop",
        main: { branch: "main" },
        remote,
        mirror: { syncedAt: "2026-12-20T10:00:00Z", divergedSince: null },
        connection: {
          stands: {
            word,
            label: "GitHub",
            line: word,
            tone: "quiet",
            moving: false,
            since: null,
            seen: null,
          },
          turn: "nobody",
          githubAppId: "1",
          installationId: "2",
          account: "example",
        },
      },
    ] as unknown as ReadonlyArray<RepoListEntry>;
    const card = mirrorAskState({
      state: "open",
      pending: null,
      refusal: null,
      copy: mirrorCopy("shop", repos, 0),
      refused: null,
      mateName: "Mate",
      by: null,
      at: null,
    });
    return { card: card.kind, answer: mirrorAskAnswer("shop", repos, capabilities, 0) };
  };
  expect(seen("copying")).toEqual({ card: "othersToAnswer", answer: null });
  expect(seen("main_refused")).toEqual({ card: "othersToAnswer", answer: null });
  expect(seen("not_installed", null)).toEqual({ card: "othersToAnswer", answer: null });
  expect(seen("mate_only", null)).toEqual({ card: "waiting", answer: null });
  expect(seen("both_moved")).toEqual({ card: "done", answer: url });
  expect(seen("in_step")).toEqual({ card: "done", answer: url });
});
