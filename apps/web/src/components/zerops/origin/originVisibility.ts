/**
 * Whether GitHub shows an origin's repository to anyone, whether the organization's GitHub app
 * reaches it, and what the waiting origin card says each choice means for it: a repository GitHub
 * hides from a reader with no sign-in is private, so HQ reads it through the app whichever way it is
 * kept; one the app does not reach yet is given access by keeping it on GitHub, whose sheet adds it
 * to the app. The origin card and its container read these answers here.
 */
import {
  demandGithubVisibility,
  githubVisibility,
  type GithubVisibility,
} from "@t3tools/client-runtime/data";
import { githubName } from "@t3tools/client-runtime/zerops/repoState";
import { Atom } from "effect/reactivity";
import { useContext, useEffect } from "react";

import { AccountStoreContext } from "~/zerops/accountData";
import { useProjection } from "~/zerops/ZeropsAccountData";
import type { GitMirrorApps } from "~/zerops/useGitMirrorApps";
import { originAddress } from "./originAsk.logic";

/** The card's reading of GitHub's answer: `public`, `hidden` (private or gone) or `unknown`. */
export type OriginVisibility = GithubVisibility;

/** The GitHub API address a repository's visibility is read at; `null` off GitHub. */
export function githubVisibilityUrl(url: string): string | null {
  const name = githubName(url);
  return name === null ? null : `https://api.github.com/repos/${name}`;
}

const UNKNOWN = Atom.make<GithubVisibility>("unknown");

/**
 * Whether GitHub shows the repository at `url` to anyone, read once per address while `enabled`;
 * `unknown` while read, off GitHub, and on any failure.
 */
export function useGithubVisibility(url: string, enabled: boolean): GithubVisibility {
  const store = useContext(AccountStoreContext);
  const address = enabled ? githubVisibilityUrl(url) : null;
  useEffect(() => {
    if (store === null || address === null) return;
    return demandGithubVisibility({ store, address });
  }, [store, address]);
  return useProjection(githubVisibility, address, UNKNOWN);
}

/**
 * Whether the organization's GitHub app reaches the repository at `url`, as HQ lists its
 * installations: `reached` by an accepted installation of an app set up for Mate, `not-reached`
 * when every installation answered and none does, else `unknown` (still read, unanswered, waiting
 * to be remade). HQ reads a private repository only through the app, either way it is kept.
 */
export type OriginAppReach = "reached" | "not-reached" | "unknown";

export function originAppReach(url: string, apps: GitMirrorApps | null): OriginAppReach {
  const wanted = githubName(url)?.toLowerCase();
  if (wanted === undefined || apps === null || apps.kind === "unknown") return "unknown";
  const sealed = new Set(apps.apps.filter((app) => app.setUpBy !== null).map((app) => app.appId));
  const reaching = apps.installations.filter((installation) =>
    installation.repositories.some((each) => each.fullName.toLowerCase() === wanted),
  );
  if (
    reaching.some(
      (installation) => installation.standing === "accepted" && sealed.has(installation.appId),
    )
  )
    return "reached";
  if (reaching.length > 0 || apps.apps.some((app) => app.unanswered > 0)) return "unknown";
  return "not-reached";
}

/**
 * What the waiting card says each choice means, for a public, private or unread repository, and
 * whether Keep the code in Mate can work (`inMate`): not for a private repository the
 * organization's app is known not to reach, which HQ could not read. `apps` is the organization's
 * apps as HQ lists them, `null` while read.
 */
export function originAskDetails(input: {
  readonly url: string;
  readonly mateName: string;
  readonly visibility: OriginVisibility;
  readonly apps: GitMirrorApps | null;
}): { readonly words: string; readonly inMate: boolean } {
  const reach = originAppReach(input.url, input.apps);
  return {
    words: detailWords(input, reach),
    inMate: !(input.visibility === "hidden" && reach === "not-reached"),
  };
}

function detailWords(
  input: { readonly url: string; readonly mateName: string; readonly visibility: OriginVisibility },
  reach: OriginAppReach,
): string {
  const repository = githubName(input.url);
  const mate = input.mateName;
  const both = `On GitHub, ${mate} pushes its branches there and its changes open there for review. In Mate, it keeps the code here and only reads from GitHub.`;
  if (repository === null)
    return `${originAddress(input.url)} isn't on GitHub, so ${mate} keeps the code in Mate and only reads from it.`;
  if (input.visibility !== "hidden") return both;
  switch (reach) {
    case "reached":
      return `${repository} is private, and your organization's GitHub app reaches it, so ${mate} reads it through the app whichever you choose. ${both}`;
    // GitHub hides a private repository and a missing one alike from a reader with no sign-in.
    case "not-reached":
      return `GitHub doesn't show ${repository} to anyone signed out: it's private, or not there. If it's private, your organization's GitHub app can't reach it yet, so ${mate} can't read it: Keep the code on GitHub to give the app access, and ${mate} pushes its branches there. Once the app reaches it, Keep the code in Mate works too. If the address is wrong, tell ${mate} the right one.`;
    case "unknown":
      return `GitHub doesn't show ${repository} to anyone signed out: it's private, or not there. If it's private, ${mate} reads it through your organization's GitHub app, whichever you choose. ${both} If the app can't reach it yet, Keep the code on GitHub lets you give it access.`;
  }
}
