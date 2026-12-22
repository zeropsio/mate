import { describe, expect, it } from "vite-plus/test";

import { githubVisibilityOf } from "@t3tools/client-runtime/data";
import type { HqGithubReach } from "@t3tools/shared/hqGithub";
import type { GithubReach } from "~/zerops/useGitMirrorApps";

import { originAskState, type OriginBringing } from "./originAsk.logic";
import {
  githubVisibilityUrl,
  type OriginAppReach,
  originAppReach,
  originAskDetails,
} from "./originVisibility";

const url = "https://github.com/acme/shop";
describe("origin ask, a private repository", () => {
  // witness: apps/web/src/components/zerops/origin/originVisibility.ts | return "reached"; → return "not-reached";
  it("OASK-PRIVATE: A private GitHub repository the organization's GitHub app reaches says the Mate reads it through the app whichever way is picked, and both ways are offered; one the app is known not to reach says the app can't reach it yet and how to give it access, and Keep the code in Mate first goes to GitHub to give it (D7); when the web cannot tell, the words say the app reads it either way and how to give access if it can't; breaks: the card says the Mate can't read a repository it reads, or keeps the code in Mate before the app can read it", () => {
    expect([200, 404, 403, null].map(githubVisibilityOf)).toEqual([
      "public",
      "hidden",
      "unknown",
      "unknown",
    ]);
    expect(githubVisibilityUrl(url)).toBe("https://api.github.com/repos/acme/shop");
    expect(githubVisibilityUrl("https://gitlab.com/acme/shop")).toBeNull();

    const answer = (...states: ReadonlyArray<HqGithubReach["state"]>): GithubReach => ({
      kind: "known",
      checking: false,
      apps: states.map((state, at) => ({
        appId: 41 + at,
        reached: state !== "not_reached",
        state,
      })),
    });
    expect(originAppReach(answer("accepted"))).toBe("reached");
    expect(originAppReach(answer("not_reached", "accepted"))).toBe("reached");
    expect(originAppReach(answer("not_reached"))).toBe("not-reached");
    // No app at all: none reaches it.
    expect(originAppReach(answer())).toBe("not-reached");
    expect(originAppReach({ kind: "reading" })).toBe("unknown");
    expect(originAppReach({ kind: "unknown" })).toBe("unknown");
    // An installation that waits, is suspended or HQ has no record of, or an app GitHub did not answer for: not known.
    for (const state of ["waiting", "suspended", "unrecorded", "unknown"] as const)
      expect(originAppReach(answer("not_reached", state))).toBe("unknown");

    const words = (reach: OriginAppReach) =>
      originAskDetails({ url, mateName: "Amos", visibility: "hidden", reach }).words;
    expect(words("reached")).toContain(
      "your organization's GitHub app reaches it, so Amos reads it through the app whichever you choose",
    );
    expect(words("reached")).toContain("In Mate,");
    expect(words("not-reached")).toContain("can't reach it yet");
    expect(words("not-reached")).toContain("either choice first gives the app access on GitHub");
    expect(words("unknown")).toBe(
      "GitHub doesn't show acme/shop to anyone signed out: it's private, or not there. If it's private, Amos reads it through your organization's GitHub app, whichever you choose. On GitHub, Amos pushes its branches there and its changes open there for review. In Mate, it keeps the code here and only reads from GitHub. If the app can't reach it yet, Keep the code on GitHub lets you give it access.",
    );
    const offer = (visibility: "hidden" | "public", reach: OriginAppReach) =>
      originAskDetails({ url, mateName: "Amos", visibility, reach });
    for (const reach of ["reached", "not-reached", "unknown"] as const) {
      expect(offer("public", reach).words).toContain("In Mate,");
      expect(offer("public", reach).inMate).toBe(true);
    }
    expect(offer("hidden", "not-reached").inMate).toBe(false);
    expect(offer("hidden", "reached").inMate).toBe(true);
    expect(offer("hidden", "unknown").inMate).toBe(true);
  });

  // witness: apps/web/src/components/zerops/origin/originVisibility.ts |       return `GitHub doesn't show ${repository} to anyone signed out: it's private, or not there. If it's private, your organization's GitHub app can't reach it yet, so either choice first gives the app access on GitHub. On GitHub, ${mate} then pushes its branches there; in Mate, ${mate} brings the code in and only reads it. If the address is wrong, tell ${mate} the right one.`; →       return `${repository} is private.`;
  it("OASK-PRIVATE-GONE: A repository GitHub hides from anyone signed out is said to be private or not there, and the words say what to do for each; breaks: a mistyped address is called private and the person gives the app access to a repository that doesn't exist (audit 25)", () => {
    const said = originAskDetails({
      url,
      mateName: "Amos",
      visibility: "hidden",
      reach: "not-reached",
    }).words;
    expect(said).toContain("it's private, or not there");
    expect(said).toContain("If the address is wrong, tell Amos the right one.");
  });

  // witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |         ...(running === null ? {} : { since: running }), →         ...{},
  it("OASK-KEEPING: Keep the code in Mate pressed on a GitHub repository says at once that the code is being brought in from GitHub, and once HQ's record shows the start it counts from it in every tab; breaks: the pressed button looks pressed and nothing shows for the half minute HQ takes", () => {
    const at = (pending: "declined" | null, bringing: OriginBringing) =>
      originAskState({
        state: "open",
        pending,
        bringing,
        outcome: { kind: "mounting" },
        url,
        mateName: "Amos",
        by: null,
        at: null,
      });
    const working = {
      kind: "working",
      words: "Bringing the code of acme/shop into Mate from GitHub…",
      pressed: null,
    };
    expect(at("declined", { kind: "none" })).toEqual(working);
    expect(at(null, { kind: "running", since: "2026-12-21T13:16:00Z" })).toEqual({
      ...working,
      since: "2026-12-21T13:16:00Z",
    });
  });
});
