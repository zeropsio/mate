/**
 * GitHub's answer whether a repository shows to anyone, asked once per address with no sign-in and
 * no credentials: 200 is public, 404 hidden (private or gone). Any other answer or failure stays
 * unread, so a reader keeps its neutral words.
 */
import { githubVisibilityScope } from "../families/githubVisibility.ts";
import { githubVisibilityOf } from "../projections/githubVisibility.ts";
import { browserTransportFetch } from "./mateTransport.ts";
import { demandOnceRead } from "./onceRead.ts";

export function demandGithubVisibility({
  store,
  address,
  fetch = browserTransportFetch,
}: {
  readonly store: Parameters<typeof demandOnceRead>[0]["store"];
  /** `https://api.github.com/repos/<owner>/<name>`. */
  readonly address: string;
  readonly fetch?: typeof browserTransportFetch;
}): () => void {
  return demandOnceRead({
    store,
    family: "githubVisibility",
    id: address,
    scope: githubVisibilityScope(address),
    failure: "GitHub did not say whether the repository is public.",
    read: async (signal) => {
      const response = await fetch(address, {
        signal,
        credentials: "omit",
        headers: { Accept: "application/vnd.github+json" },
      });
      const visibility = githubVisibilityOf(response.status);
      if (visibility === "unknown") throw new Error("GitHub gave no visibility.");
      return {
        family: "githubVisibility",
        id: address,
        value: { address, visibility },
        revision: { kind: "zerops", version: null },
      };
    },
  });
}
