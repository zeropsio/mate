import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import { mirrorAskState, mirrorRemote, mirrorStopped } from "./mirror/mirrorAsk.logic.ts";

// witness: apps/web/src/components/zerops/mirror/mirrorAsk.logic.ts | hqMirrors(remote) ? remote.url : null → remote?.url ?? null
it("MN-MIRROR-CONNECTED: An ask to connect a repository to GitHub is answered only by a remote HQ keeps in step, through a working app; breaks: the agent hears the person connected it for a repository a token reaches or an app no longer does", () => {
  const url = "https://github.com/acme/shop.git";
  const answered = (remote: object | null) =>
    mirrorRemote("shop", [{ name: "shop", remote } as unknown as RepoListEntry]);
  expect({
    app: answered({ url, via: "app", invalidSince: null }),
    stopped: answered({ url, via: "app", invalidSince: "2026-12-20T10:00:00Z" }),
    token: answered({ url, via: "token", invalidSince: null }),
    none: answered(null),
  }).toEqual({ app: url, stopped: null, token: null, none: null });
});

// witness: apps/web/src/components/zerops/mirror/mirrorAsk.logic.ts | told: input.stopped, → told: null,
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
      remote: mirrorRemote("shop", repos),
      stopped: mirrorStopped("shop", repos, 0, "Ezra"),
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
