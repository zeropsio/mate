import type { ThreadLinkedPullRequest } from "@t3tools/contracts";

export interface ThreadPrPresentation {
  readonly number: number;
  readonly repository: string;
  readonly url: string;
  readonly label: string;
  readonly accessibilityLabel: string;
  readonly textClassName: string;
}

export function presentThreadPr(linkedPullRequest: ThreadLinkedPullRequest): ThreadPrPresentation {
  return {
    number: linkedPullRequest.number,
    repository: linkedPullRequest.repository,
    url: linkedPullRequest.url,
    label: String(linkedPullRequest.number),
    accessibilityLabel: `Change #${linkedPullRequest.number}`,
    textClassName: "text-foreground-tertiary",
  };
}
