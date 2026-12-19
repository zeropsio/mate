/** Whether GitHub shows a repository to anyone, as its read says; `unknown` while unread or unanswered. */
import type { Projection } from "../store.ts";

export type GithubVisibility = "public" | "hidden" | "unknown";

/**
 * GitHub's answer to a reader with no sign-in: `public` (200), `hidden` (404: private, or no
 * repository at that address), `unknown` otherwise (a limit, no answer).
 */
export function githubVisibilityOf(status: number | null): GithubVisibility {
  if (status === 200) return "public";
  if (status === 404) return "hidden";
  return "unknown";
}

export const githubVisibility: Projection<string, GithubVisibility> = {
  name: "githubVisibility",
  keyOf: (address) => address,
  equals: (a, b) => a === b,
  derive: (read, address) => {
    const fact = read.fact("githubVisibility", address);
    return fact.kind === "known" ? fact.value.visibility : "unknown";
  },
};
