import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import type { RepoListEntry } from "@t3tools/shared/hqChanges";

import { closeAccountLifetime, openAccountLifetime } from "~/zerops/accountLifetime";
import { markOriginTrip, originTripBack, takeOriginTrip } from "../github/githubTripPress";
import {
  FOLLOW_UNANSWERED,
  originAskGroup,
  originAsksFromKey,
  originAsksKey,
  originFollowed,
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
  expect(group.outcome(listed)).toEqual({ kind: "copied" });
  expect(group.open).toEqual(["r-1", "r-2"]);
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

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |       return "Only an Owner or Admin of your organization keeps a GitHub repository's code in Mate. The question stays open for one of them."; →       return answer();
it("OASK-MEMBER-KEEP-OPEN: A member's Keep the code in Mate tells the Mate nothing and says an Owner or Admin answers, so the ask stays open for them; breaks: the Mate takes the code as kept in Mate though HQ never follows the repository (audit item 2)", async () => {
  let told = 0;
  const said = await keepInMate(
    "https://github.com/krls2020/gite2e-shop",
    "owner-or-admin",
    async () => {
      told += 1;
      return null;
    },
  );
  expect(told).toBe(0);
  expect(said).toContain("Owner or Admin");
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |     if (refused !== null) return refused; →     if (typeof refused === "string") return refused;
it("OASK-FOLLOW-UNANSWERED: A Keep in Mate whose follow HQ did not answer in time tells the Mate nothing and hands the card the wait, never a failure; breaks: the card calls the follow failed and the Mate is told while HQ still copies the code in (b73)", async () => {
  let told = 0;
  const said = await keepInMate(
    "https://github.com/krls2020/gite2e-shop",
    async () => FOLLOW_UNANSWERED,
    async () => {
      told += 1;
      return null;
    },
  );
  expect(told).toBe(0);
  expect(said).toBe(FOLLOW_UNANSWERED);
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |   return asked.every((name) => { →   return asked.some((name) => {
it("OASK-FOLLOWED-LATE: The card reads a follow HQ answered late as landed only once HQ's record follows the asked address for every asked repository; breaks: the Mate hears the code is in Mate while one repository still has none", () => {
  const url = "https://github.com/krls2020/gite2e-shop";
  const entry = (name: string, follows?: string) =>
    ({ name, ...(follows === undefined ? {} : { follows }) }) as const;
  expect([
    originFollowed(undefined, ["app"], url),
    originFollowed([entry("app", `${url}.git`), entry("web")], ["app", "web"], url),
    originFollowed(
      [entry("app", url), entry("web", "https://github.com/krls2020/other")],
      ["app", "web"],
      url,
    ),
    originFollowed([entry("app", `${url}.git`), entry("web", url)], ["app", "web"], url),
  ]).toEqual([false, false, false, true]);
});
