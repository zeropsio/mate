/**
 * Whether GitHub shows an origin's repository to anyone, and what the waiting origin card says
 * each choice means for it: a repository GitHub hides from a reader with no sign-in is private, so
 * the Mate reaches it only by keeping it on GitHub, where the sheet gives the organization's GitHub
 * app access. The origin card and its container read these answers here.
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

/** What the waiting card says each choice means, for a public, hidden or unread repository. */
export function originAskDetails(input: {
  readonly url: string;
  readonly mateName: string;
  readonly visibility: OriginVisibility;
}): string {
  const repository = githubName(input.url);
  if (repository === null)
    return `${originAddress(input.url)} isn't on GitHub, so ${input.mateName} keeps the code in Mate and only reads from it.`;
  if (input.visibility === "hidden")
    return `${repository} is private, so ${input.mateName} can't read it yet. Keep the code on GitHub to give it access: you pick the repository for your organization's GitHub app, and ${input.mateName} pushes its branches there.`;
  return `On GitHub, ${input.mateName} pushes its branches there and its changes open there for review. In Mate, it keeps the code here and only reads from GitHub.`;
}
