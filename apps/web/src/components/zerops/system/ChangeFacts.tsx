/** What a change's row says at its end, wherever it stands: when it last moved, its pull requests. */
import { ArrowUpRightIcon } from "lucide-react";

import { agoWords } from "@t3tools/shared/timeWords";
import { pullRequestLinkWords, pullRequestName } from "~/zerops/automatedMate.logic";
import { useNowMs } from "~/zerops/useNowMs";

import { InlineButton } from "../../ui/button";

/** When something last moved, in a row's facts: muted, its figures on one edge. */
const CHANGE_TIME =
  "pt-0.5 text-caption leading-4.5 whitespace-nowrap text-muted-foreground tabular-nums";

/** When something last moved, as a card's rows say it: `9m`, `6h`, `2d`. */
export function ChangeAge({
  at,
  className = CHANGE_TIME,
}: {
  readonly at: string | undefined;
  readonly className?: string;
}) {
  const nowMs = useNowMs();
  const when = agoWords(at, nowMs, { style: "bare" }) ?? "";
  return when.length === 0 ? null : <span className={className}>{when}</span>;
}

/**
 * A change's pull requests on GitHub, out to each: "PR #14", or each after its repository's name
 * ("api PR #14 · web PR #9") where it has one in several.
 */
export function PullRequestLinks({
  pullRequests,
}: {
  readonly pullRequests: ReadonlyArray<{
    readonly repo: string;
    readonly pullRequest: {
      readonly number: number;
      readonly url: string;
      readonly state: "open" | "closed" | "merged";
      readonly checks?: "pending" | "passing" | "failing";
    };
  }>;
}) {
  const named = pullRequests.length > 1;
  return pullRequests.map(({ repo, pullRequest }) => (
    <InlineButton
      aria-label={pullRequestLinkWords(pullRequest, named ? repo : undefined)}
      key={repo}
      render={<a href={pullRequest.url} rel="noreferrer" target="_blank" />}
      tone="muted"
    >
      {pullRequestName(pullRequest, named ? repo : undefined)}
      <ArrowUpRightIcon aria-hidden="true" />
    </InlineButton>
  ));
}
