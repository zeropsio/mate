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
import type { GithubReach } from "~/zerops/useGitMirrorApps";
import { originAddress } from "@t3tools/shared/askWords";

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
 * Whether the organization's GitHub apps reach the repository, as GitHub answers for it alone
 * (`useGithubReach`): `reached` by an installation an Owner or Admin accepted, `not-reached` when
 * every app answered and none reaches it (or there is none), else `unknown` (still read, unanswered,
 * or reached only by an installation that waits, is suspended or HQ has no record of). HQ reads a
 * private repository only through an app, either way it is kept.
 */
export type OriginAppReach = "reached" | "not-reached" | "unknown";

export function originAppReach(reach: GithubReach): OriginAppReach {
  if (reach.kind !== "known") return "unknown";
  if (reach.apps.some((app) => app.state === "accepted")) return "reached";
  return reach.apps.every((app) => app.state === "not_reached") ? "not-reached" : "unknown";
}

/**
 * What the waiting card says each choice means, for a public, private or unread repository, and
 * whether Keep the code in Mate can be answered at once (`inMate`): not for a private repository
 * the organization's app is known not to reach, which HQ could not read, so the press first gives
 * the app access on GitHub (D7). `reach` is the apps' reach of
 * it (`originAppReach`).
 */
export function originAskDetails(input: {
  readonly url: string;
  readonly mateName: string;
  readonly visibility: OriginVisibility;
  readonly reach: OriginAppReach;
}): { readonly words: string; readonly inMate: boolean } {
  const { reach } = input;
  return {
    words: detailWords(input, reach),
    inMate: !(input.visibility === "hidden" && reach === "not-reached"),
  };
}

/**
 * The same for a member, whom HQ lets keep the code in Mate but not connect GitHub: `keeps` false
 * for one who only reads the project and answers neither. HQ admits a private repository to a member
 * only where a project they read holds its code already.
 */
export function originMemberWords(input: {
  readonly url: string;
  readonly mateName: string;
  readonly organization: string | undefined;
  readonly visibility: OriginVisibility;
  readonly keeps: boolean;
}): string {
  const { mateName: mate } = input;
  const admin = `an Owner or Admin of ${input.organization ?? "your organization"}`;
  if (!input.keeps)
    return `You can only read this project. Someone who works on it can keep the code in Mate, and ${admin} can also connect it to GitHub.`;
  if (input.visibility === "hidden")
    return `${githubName(input.url) ?? originAddress(input.url)} is private, or not there. Press Keep the code in Mate: if a project you work in already has it, ${mate} gets it at once. Otherwise the question goes to ${admin}, who finds it in Needs you.`;
  return `In Mate, ${mate} keeps the code here and only reads from GitHub. To have its changes open on GitHub, ask ${admin}: they answer this same question.`;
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
      return `GitHub doesn't show ${repository} to anyone signed out: it's private, or not there. If it's private, your organization's GitHub app can't reach it yet, so either choice first gives the app access on GitHub. On GitHub, ${mate} then pushes its branches there; in Mate, ${mate} brings the code in and only reads it. If the address is wrong, tell ${mate} the right one.`;
    case "unknown":
      return `GitHub doesn't show ${repository} to anyone signed out: it's private, or not there. If it's private, ${mate} reads it through your organization's GitHub app, whichever you choose. ${both} If the app can't reach it yet, Keep the code on GitHub lets you give it access.`;
  }
}
