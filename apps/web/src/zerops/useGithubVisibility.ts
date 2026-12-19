/**
 * Whether GitHub shows a repository to anyone, read once from its public API with no sign-in
 * (`githubVisibilityOf`): the origin card leads a private repository to the GitHub app's access.
 * `unknown` while read, off GitHub, when `enabled` is false, and on any failure.
 */
import { useEffect, useState } from "react";

import {
  type GithubVisibility,
  githubVisibilityOf,
  githubVisibilityUrl,
} from "~/components/zerops/origin/originAsk.logic";

export function useGithubVisibility(url: string, enabled: boolean): GithubVisibility {
  const [read, setRead] = useState<{ readonly url: string; readonly visibility: GithubVisibility }>(
    { url: "", visibility: "unknown" },
  );
  const address = enabled ? githubVisibilityUrl(url) : null;
  useEffect(() => {
    if (address === null) return;
    const stop = new AbortController();
    fetch(address, {
      signal: stop.signal,
      credentials: "omit",
      headers: { Accept: "application/vnd.github+json" },
    })
      .then((answer) => setRead({ url: address, visibility: githubVisibilityOf(answer.status) }))
      .catch(() => {
        if (!stop.signal.aborted) setRead({ url: address, visibility: "unknown" });
      });
    return () => stop.abort();
  }, [address]);
  return address !== null && read.url === address ? read.visibility : "unknown";
}
