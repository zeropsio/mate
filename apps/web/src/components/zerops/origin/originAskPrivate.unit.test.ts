import { describe, expect, it } from "vite-plus/test";

import { githubVisibilityOf } from "@t3tools/client-runtime/data";
import type { GitMirrorApps } from "~/zerops/useGitMirrorApps";

import { originAskState } from "./originAsk.logic";
import { githubVisibilityUrl, originAppReach, originAskDetails } from "./originVisibility";

const url = "https://github.com/acme/shop";
const app = {
  appId: 41,
  name: "Acme Mate",
  slug: "acme-mate",
  owner: "acme",
  ownerType: "Organization",
  botLogin: "acme-mate[bot]",
  setUpBy: "u-dana",
  setUpAt: "2026-11-02T09:00:00Z",
  public: true,
  installUrl: "https://github.com/apps/acme-mate/installations/new",
  appUrl: "https://github.com/apps/acme-mate",
  installTrip: true,
  unanswered: 0,
} as const;
const installation = {
  installationId: 7001,
  appId: 41,
  account: "acme",
  accountType: "Organization",
  standing: "accepted",
  addedBy: "u-ada",
  manageUrl: "https://github.com/organizations/acme/settings/installations/7001",
  createsRepositories: false,
  repositories: [
    { id: 1, fullName: "Acme/Shop", private: true, defaultBranch: "main", usedBy: null },
  ],
} as const;
const apps = (over: Partial<Extract<GitMirrorApps, { kind: "ready" }>>): GitMirrorApps => ({
  kind: "ready",
  apps: [app],
  installations: [installation],
  ...over,
});

describe("origin ask, a private repository", () => {
  // witness: apps/web/src/components/zerops/origin/originVisibility.ts | return "reached"; → return "not-reached";
  it("OASK-PRIVATE: A private GitHub repository the organization's GitHub app reaches says the Mate reads it through the app whichever way is picked, and both ways are offered; one the app is known not to reach says the app can't reach it yet and how to give it access, and Keep the code in Mate is not offered; when the web cannot tell, the words say the app reads it either way and how to give access if it can't; breaks: the card says the Mate can't read a repository it reads, or offers Keep in Mate where HQ cannot read it", () => {
    expect([200, 404, 403, null].map(githubVisibilityOf)).toEqual([
      "public",
      "hidden",
      "unknown",
      "unknown",
    ]);
    expect(githubVisibilityUrl(url)).toBe("https://api.github.com/repos/acme/shop");
    expect(githubVisibilityUrl("https://gitlab.com/acme/shop")).toBeNull();

    expect(originAppReach(url, apps({}))).toBe("reached");
    expect(originAppReach(url, apps({ installations: [] }))).toBe("not-reached");
    expect(originAppReach(url, null)).toBe("unknown");
    expect(originAppReach(url, { kind: "unknown" })).toBe("unknown");
    // A waiting installation, an app waiting to be remade, or an installation GitHub did not answer: not known.
    expect(
      originAppReach(url, apps({ installations: [{ ...installation, standing: "waiting" }] })),
    ).toBe("unknown");
    expect(originAppReach(url, apps({ apps: [{ ...app, setUpBy: null }] }))).toBe("unknown");
    expect(
      originAppReach(url, apps({ apps: [{ ...app, unanswered: 1 }], installations: [] })),
    ).toBe("unknown");

    const reached = apps({});
    const notReached = apps({ installations: [] });
    const words = (of: GitMirrorApps | null) =>
      originAskDetails({ url, mateName: "Amos", visibility: "hidden", apps: of }).words;
    expect(words(reached)).toContain(
      "your organization's GitHub app reaches it, so Amos reads it through the app whichever you choose",
    );
    expect(words(reached)).toContain("In Mate,");
    expect(words(notReached)).toContain("can't reach it yet");
    expect(words(notReached)).toContain("Keep the code on GitHub to give the app access");
    expect(words(null)).toBe(
      "GitHub doesn't show acme/shop to anyone signed out: it's private, or not there. If it's private, Amos reads it through your organization's GitHub app, whichever you choose. On GitHub, Amos pushes its branches there and its changes open there for review. In Mate, it keeps the code here and only reads from GitHub. If the app can't reach it yet, Keep the code on GitHub lets you give it access.",
    );
    const offer = (visibility: "hidden" | "public", of: GitMirrorApps | null) =>
      originAskDetails({ url, mateName: "Amos", visibility, apps: of });
    for (const of of [reached, notReached, null]) {
      expect(offer("public", of).words).toContain("In Mate,");
      expect(offer("public", of).inMate).toBe(true);
    }
    expect(offer("hidden", notReached).inMate).toBe(false);
    expect(offer("hidden", reached).inMate).toBe(true);
    expect(offer("hidden", null).inMate).toBe(true);
  });

  // witness: apps/web/src/components/zerops/origin/originVisibility.ts |       return `GitHub doesn't show ${repository} to anyone signed out: it's private, or not there. If it's private, your organization's GitHub app can't reach it yet, so ${mate} can't read it: Keep the code on GitHub to give the app access, and ${mate} pushes its branches there. Once the app reaches it, Keep the code in Mate works too. If the address is wrong, tell ${mate} the right one.`; →       return `${repository} is private.`;
  it("OASK-PRIVATE-GONE: A repository GitHub hides from anyone signed out is said to be private or not there, and the words say what to do for each; breaks: a mistyped address is called private and the person gives the app access to a repository that doesn't exist (audit 25)", () => {
    const said = originAskDetails({
      url,
      mateName: "Amos",
      visibility: "hidden",
      apps: apps({ installations: [] }),
    }).words;
    expect(said).toContain("it's private, or not there");
    expect(said).toContain("If the address is wrong, tell Amos the right one.");
  });

  // witness: apps/web/src/components/zerops/origin/originAsk.logic.ts | ...(input.since == null ? {} : { since: input.since }), → ...{},
  it("OASK-KEEPING: Keep the code in Mate pressed on a GitHub repository says at once that the code is being brought in from GitHub, counting from the press, until the engine records the pick; breaks: the pressed button looks pressed and nothing shows for the half minute HQ takes", () => {
    expect(
      originAskState({
        state: "open",
        pending: "declined",
        since: "2026-12-21T13:16:00Z",
        outcome: { kind: "mounting" },
        url,
        mateName: "Amos",
        by: null,
        at: null,
      }),
    ).toEqual({
      kind: "working",
      words: "Bringing the code of acme/shop into Mate from GitHub…",
      pressed: null,
      since: "2026-12-21T13:16:00Z",
    });
  });
});
