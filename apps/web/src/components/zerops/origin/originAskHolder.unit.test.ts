import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import type { HqFollowing, RepoListEntry } from "@t3tools/shared/hqChanges";

import { mirrorAskAnswer } from "../mirror/mirrorAsk.logic";
import { closeAccountLifetime, openAccountLifetime } from "~/zerops/accountLifetime";
import { markOriginTrip, originTripBack, takeOriginTrip } from "../github/githubTripPress";
import {
  originAskGroup,
  originAskSeat,
  originAsksFromKey,
  originAsksKey,
  originAskAnswer,
  originAskState,
  originBringing,
  originLeft,
  originNotBrought,
  keepInMate,
} from "./originAsk.logic";

const URL_ = "https://github.com/krls2020/gite2e-shop";
const ask = (requestId: string, repo: string) =>
  ({ requestId, url: URL_, repo, reason: null, state: "open", answer: null }) as const;
const wired = (name: string): RepoListEntry =>
  ({
    name,
    remote: {
      url: `${URL_}.git`,
      via: "app",
      githubAppId: 7,
      invalidSince: null,
      divergedSince: null,
    },
    mirror: { syncedAt: "2026-12-21T17:00:00.000Z", divergedSince: null },
  }) as never;

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |     holder: (listed) => holderOf(listed), →     holder: () => kept[0] ?? "",
it("OASK-ONE-HOLDER: Two open asks naming one GitHub address are held by one HQ repository: the one HQ already wired to the address, else the first, and the card's outcome is that one's; breaks: the card connects the second repository to the same GitHub repository and HQ refuses it remote_taken, or waits forever on a repository that never keeps the code (audit item 10)", () => {
  const group = originAskGroup(
    originAsksFromKey(originAsksKey([ask("r-1", "app"), ask("r-2", "web")])),
  );
  expect(group.holder([{ name: "app" } as never, { name: "web" } as never])).toBe("app");
  const listed = [{ name: "app" } as never, wired("web")];
  expect(group.holder(listed)).toBe("web");
  expect(group.outcome(listed, 0)).toEqual({ kind: "copied" });
  expect(group.open).toEqual(["r-1", "r-2"]);
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts | mayConnect === true ? "answers" : "watches" → "watches"
it("OASK-SEAT: An Owner or Admin answers the question from another person's conversation, which they only read, since HQ carries the answer out and tells the Mate; anybody else who only reads it, and one HQ has not answered for, watches; breaks: a member's card says an Owner or Admin answers here, and the Owner who opens it finds nothing to press", () => {
  expect([true, false, undefined].map((may) => originAskSeat(true, may))).toEqual([
    "answers",
    "watches",
    "watches",
  ]);
  const refused = [{ repo: "web", code: "origin_needs_admin" }];
  expect(originNotBrought(refused, 1, true)).toBeNull();
  expect(originNotBrought(refused, 1, false)).toContain("Owner or Admin");
  expect([true, false, undefined].map((may) => originAskSeat(false, may))).toEqual([
    "writes",
    "writes",
    "writes",
  ]);
});

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
      key: (index: number) => [...store.keys()][index] ?? null,
      get length() {
        return store.size;
      },
    },
    dispatchEvent: () => true,
    CustomEvent: class {},
  };
  openAccountLifetime("u-ada");
});
afterEach(() => {
  closeAccountLifetime();
  delete (globalThis as { window?: unknown }).window;
});

// witness: apps/web/src/components/zerops/github/githubTripPress.ts |   originTrip.write(null); →   void originTrip;
it("OASK-TRIP-RECORD: A trip to GitHub pressed by the signed-in person is carried out on return once, within 15 minutes, and a return address no press of this tab made carries nothing out; breaks: a crafted or reloaded return link connects a repository the person never pressed, or a later return connects again (design D1, D2)", () => {
  const mark = "github.com/krls2020/gite2e-shop";
  const back = "https://mate.example/t/1?keep-on-github=github.com%2Fkrls2020%2Fgite2e-shop";
  expect(takeOriginTrip(mark)).toBe(null);
  markOriginTrip(mark, "declined", back, 1_000);
  expect(originTripBack(2_000)).toBe(back);
  expect(takeOriginTrip("github.com/krls2020/other", 2_000)).toBe(null);
  expect(takeOriginTrip(mark, 2_000)).toBe("declined");
  expect(takeOriginTrip(mark, 3_000)).toBe(null);
  markOriginTrip(mark, "connected", back, 1_000);
  expect(originTripBack(1_000 + 16 * 60_000)).toBe(null);
  expect(takeOriginTrip(mark, 1_000 + 16 * 60_000)).toBe(null);
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |   return follow(url); →   return (await follow(url)) === null ? null : answer();
it("OASK-MEMBER-KEEP-OPEN: A Keep the code in Mate HQ refuses a member tells the Mate nothing and says an Owner or Admin answers, so the ask stays open for them; breaks: the Mate takes the code as kept in Mate though HQ never follows the repository (audit item 2)", async () => {
  let told = 0;
  const said = await keepInMate(
    "https://github.com/krls2020/gite2e-shop",
    async () => originNotBrought([{ repo: "web", code: "origin_needs_admin" }], 1),
    async () => {
      told += 1;
      return null;
    },
  );
  expect(told).toBe(0);
  expect(said).toContain("Owner or Admin");
});

const AT = "2026-12-22T03:10:00.000Z";
const following = (
  repo: string,
  state: HqFollowing["state"],
  said: Partial<HqFollowing> = {},
): HqFollowing => ({
  id: "f0b1f7ae-2a5e-4a0b-9d5e-6a1f3f0f7c11",
  repo,
  url: `${URL_}.git`,
  ref: null,
  state,
  code: null,
  by: "u-ada",
  at: AT,
  ...said,
});
const follows = (name: string, url = URL_) => ({ name, follows: url });

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |   if (running !== undefined) return { kind: "running", since: running.at }; →   void running;
it("OASK-BRINGING: The card reads HQ's record of a started follow: running since its start while any asked repository is still on its way, kept once each was brought in and follows the address, and nothing from a start for another address or branch or from a list not read; breaks: a tab opened after the press offers the choice again while HQ copies the code in, or calls it kept while one repository has none", () => {
  const ask = { url: URL_ };
  expect([
    originBringing(undefined, undefined, ["app"], ask),
    originBringing(
      [following("app", "done"), following("web", "running")],
      [follows("app")],
      ["app", "web"],
      ask,
    ),
    originBringing([following("app", "done")], undefined, ["app"], ask),
    originBringing(
      [following("app", "done")],
      [follows("app"), { name: "web" }],
      ["app", "web"],
      ask,
    ),
    originBringing([following("app", "running", { ref: "next" })], [], ["app"], ask),
    originBringing(
      [following("app", "running", { url: "https://github.com/o/other" })],
      [],
      ["app"],
      ask,
    ),
    originBringing([following("app", "done")], [follows("app", `${URL_}.git`)], ["app"], ask),
  ]).toEqual([
    { kind: "none" },
    { kind: "running", since: AT },
    { kind: "none" },
    { kind: "none" },
    { kind: "none" },
    { kind: "none" },
    { kind: "kept" },
  ]);
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |   if (failed.length > 0) return { kind: "failed", parts: failed }; →   void failed;
it("OASK-PART-FAILED: Where one of several asked repositories was not brought in, the card names that one and why, stays open, and choosing again starts it alone; breaks: a failed part passes for kept or for nothing, or the repeat copies the finished ones again", () => {
  const record = [
    following("app", "done"),
    following("web", "failed", { code: "origin_unreadable" }),
    following("api", "failed", { code: "a_code_of_tomorrow" }),
  ];
  const repos = [follows("app"), { name: "web" }, { name: "api" }];
  const asked = ["app", "web", "api"];
  const bringing = originBringing(record, repos, asked, { url: URL_ });
  expect(bringing.kind).toBe("failed");
  const said = originNotBrought(bringing.kind === "failed" ? bringing.parts : [], asked.length);
  expect(said).toMatch(/^web: .+ api: The code wasn't brought in from GitHub\. Choose again\.$/u);
  expect(originNotBrought([{ repo: "web", code: "not_finished" }], 1)).toBe(
    "Bringing the code in from GitHub didn't finish. Choose again.",
  );
  expect(
    originAskState({
      state: "open",
      pending: null,
      bringing,
      outcome: { kind: "mounting" },
      url: URL_,
      mateName: "Amos",
      by: null,
      at: null,
    }),
  ).toEqual({ kind: "waiting" });
  expect(originLeft(record, repos, asked, { url: URL_ })).toEqual(["web", "api"]);
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |   return bringing.kind === "kept" ? "declined" : null; →   return null;
it("OASK-LEFT-OPEN: An ask still open once HQ brought the code into Mate, or holds it on GitHub, is answered from any open card, whoever pressed, and not while the code is on its way; breaks: the card says kept while the Mate waits for an answer nobody gives", () => {
  const mounting = { kind: "mounting" } as const;
  expect(originAskAnswer("open", null, mounting, { kind: "kept" }, {})).toBe("declined");
  expect(originAskAnswer("open", null, { kind: "copied" }, { kind: "none" }, {})).toBe("connected");
  expect(originAskAnswer("open", null, mounting, { kind: "running", since: AT }, {})).toBe(null);
  expect(originAskAnswer("declined", null, mounting, { kind: "kept" }, {})).toBe(null);
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts | sameAddress(remote.url, url), → false,
it("OASK-HELD-ELSEWHERE: An address connected to a repository the ask does not name is that repository's, open and answered alike; breaks: the card says Not on GitHub and asks to connect again what the project's Code already connected", () => {
  const listed = [{ name: "webdev" } as never, wired("apidev")];
  for (const state of ["open", "connected"] as const) {
    const group = originAskGroup([{ ...ask("r-1", "webdev"), state }] as never);
    expect(group.holder(listed)).toBe("apidev");
    expect(group.outcome(listed, 0)).toEqual({ kind: "copied" });
  }
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts | capabilities.originOnAsk === true → false
it("OASK-SERVERWORD: Only a Mate without recovery needs the tab to report a completed copy or follow after its descriptor arrives", async () => {
  for (const [capabilities, fallback] of [
    [{ originOnAsk: true }, false],
    [undefined, false],
    [{ originTold: true }, true],
    [{}, true],
  ] as const) {
    const copied = wired("app");
    const copying = { ...copied, mirror: { ...copied.mirror!, syncedAt: null } };
    const paused = { ...copying, mirror: { ...copying.mirror, divergedSince: AT } };
    const refused = { ...copying, remote: { ...copied.remote!, pauseReason: "main_refused" } };
    for (const row of [copied, paused]) {
      expect(mirrorAskAnswer("app", [row], capabilities, 0)).toBe(
        fallback ? copied.remote!.url : null,
      );
    }
    for (const row of [copying, refused]) {
      expect(mirrorAskAnswer("app", [row], capabilities, 0)).toBeNull();
    }
    for (const kind of ["copied", "paused"] as const) {
      expect(originAskAnswer("open", null, { kind }, { kind: "none" }, capabilities)).toBe(
        fallback ? "connected" : null,
      );
    }
    expect(
      originAskAnswer("open", null, { kind: "mounting" }, { kind: "kept" }, capabilities),
    ).toBe(fallback ? "declined" : null);
  }
  expect(await keepInMate("https://git.example/web", undefined, async () => "heard")).toBe("heard");
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts | hqMirrors(remote) && → remote?.via === "app" &&
it("OASK-OR-HOLDER-STOPPED: A stopped repository keeps its own reconnect card and releases the address for another ask", () => {
  const entry = wired("api");
  const stopped = { ...entry, remote: { ...entry.remote!, invalidSince: AT } };
  const group = (name: string) =>
    originAskGroup(originAsksFromKey(originAsksKey([ask("r", name)])));
  expect(group("web").holder([stopped])).toBe("web");
  expect(group("api").holder([stopped])).toBe("api");
  expect(group("api").outcome([stopped], 0).kind).toBe("stopped");
  expect(group("web").holder([stopped, wired("job")])).toBe("job");
});
