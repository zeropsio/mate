/**
 * What an opened release carried, under its row: per repository it moved commits in, the
 * service's hostname over its changes; a repository it moved nothing in is not listed.
 *
 * Everything hangs from the row's title column and ends at the edge its age ends at, on the list's
 * own grid (`ReleaseList`): the hostname, each change's title and who made it, its number at the
 * end — a commit no change landed, its id. A change's marker stands in the gutter before the title, and a title too long for a
 * narrow column wraps: a change's row is as tall as it needs. No time is said here: the release's
 * own row says when.
 */
import { EmptyState } from "~/components/ui/empty";
import {
  groupHistory,
  historyEarlier,
  historyLine,
  type FlowReleaseRow,
  type HistoryEntry,
  type Moved,
} from "@t3tools/client-runtime/zerops";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { ChevronRightIcon } from "lucide-react";
import { InlineButton } from "~/components/ui/button";

import type { ComparedCommits } from "~/zerops/useReleaseComparisons";

import { GitBrowserLink, gitCommitLink, type GitRepoAt } from "./gitBrowser/GitBrowserLink";
import type { HistoryChange, HistoryNames } from "./ZeropsHistoryView";
import { ZeropsReadFailure } from "./ZeropsReadFailure";
import { changeTitleKey } from "./review/ZeropsReview.logic";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";

const NOWHERE: ReadonlyMap<string, string> = new Map();
const NO_TAGS: ReadonlyMap<string, ReadonlyArray<string>> = new Map();

/**
 * Props: `what` (HQ's comparison of the release, `undefined` before it is asked); `changed` (the
 * repositories it moved commits in, `reposCarried`); `appId` (the application, for a commit's page
 * in the Git browser); `recorded` (the release's own record of its changes, whose Work titles name
 * them); `names` (a Mate by its name); `onOpenChange` (opens the review of the change that landed a
 * commit, in its repository).
 */
export function ZeropsReleaseCarried({
  what,
  changed,
  appId,
  recorded,
  names,
  onOpenChange,
}: {
  readonly what: ComparedCommits | undefined;
  readonly changed: ReadonlyArray<Moved>;
  readonly appId: string;
  readonly recorded: FlowReleaseRow["history"];
  readonly names: HistoryNames;
  readonly onOpenChange?:
    | ((repository: string, change: HistoryChange, from: HTMLElement) => void)
    | undefined;
}) {
  const repositories = Map.groupBy(changed, (read) => read.repository);
  const titles = new Map(
    [...(recorded?.changes ?? []), ...(recorded?.removed ?? [])].map(
      (change) => [changeTitleKey(change.number), change.title] as const,
    ),
  );
  return (
    <div
      className="col-span-full grid min-w-0 grid-cols-subgrid px-3.5 pt-2 pb-3"
      data-zerops-surface="release-carried"
    >
      {/* From the title's column to the age's end; groups stand four times a label's gap apart. */}
      <div className="col-span-2 col-start-3 flex min-w-0 flex-col gap-4">
        {what?.state === "failed" ? (
          <ZeropsReadFailure action="Compare again" reason={what.reason} again={what.again} />
        ) : what?.state === "reading" ? (
          <Loading count={3} label="Commit messages" shape="lines" />
        ) : changed.length === 0 ? (
          <EmptyState size="line">No commits.</EmptyState>
        ) : (
          Array.from(repositories, ([repo, reads]) => (
            <Repository
              at={{ appId, repo }}
              key={repo}
              names={names}
              onOpenChange={
                onOpenChange === undefined
                  ? undefined
                  : (change, from) => {
                      onOpenChange(repo, change, from);
                    }
              }
              reads={reads}
              titles={titles}
            />
          ))
        )}
      </div>
    </div>
  );
}

/** One repository's changes, under the hostname of the service it moved. */
function Repository({
  reads,
  at,
  names,
  onOpenChange,
  titles,
}: {
  readonly reads: ReadonlyArray<Moved>;
  readonly at: GitRepoAt;
  readonly names: HistoryNames;
  readonly onOpenChange: ((change: HistoryChange, from: HTMLElement) => void) | undefined;
  readonly titles: ReadonlyMap<string, string>;
}) {
  const first = reads[0];
  // Services of a shared repository can have different baselines and overlapping commits.
  const commits =
    reads.length === 1 && first !== undefined
      ? first.commits
      : Array.from(
          new Map(
            reads.flatMap((read) => read.commits.map((commit) => [commit.sha, commit] as const)),
          ).values(),
        ).toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const entries = groupHistory({ commits, deployed: NOWHERE, tags: NO_TAGS });
  // Where ranges overlap, the largest count is a lower bound for their union.
  const earlier = historyEarlier(
    entries.length,
    Math.max(...reads.map((read) => read.total)),
    reads.length > 1,
  );
  return (
    <div className="flex min-w-0 flex-col gap-1" data-zerops-surface="release-repository">
      {/* A service's own name, in the face of names: never the face of the app's labels. */}
      <span className="truncate font-mono text-caption text-muted-foreground">
        {first?.services[0] ?? at.repo}
      </span>
      <ul className="m-0 flex min-w-0 list-none flex-col gap-2 p-0">
        {entries.map((entry) => (
          <Change
            at={at}
            entry={entry}
            key={entry.sha}
            names={names}
            onOpenChange={onOpenChange}
            titles={titles}
          />
        ))}
      </ul>
      {earlier === undefined ? null : (
        <Text className="m-0 pt-1" render={<p />} variant="note">
          {earlier}
        </Text>
      )}
    </div>
  );
}

function Change({
  entry,
  at,
  names,
  onOpenChange,
  titles,
}: {
  readonly entry: HistoryEntry;
  readonly at: GitRepoAt;
  readonly names: HistoryNames;
  readonly onOpenChange: ((change: HistoryChange, from: HTMLElement) => void) | undefined;
  readonly titles: ReadonlyMap<string, string>;
}) {
  const { change } = entry;
  // A change by the Work title its release recorded, else by its own; a commit no change landed
  // keeps its subject.
  const title =
    change === null ? entry.subject : (titles.get(changeTitleKey(change.number)) ?? change.title);
  // Who, and nothing of when: the clock is left out, so the line says no age.
  const who = historyLine(entry, undefined, names);
  return (
    <li className="relative flex min-w-0 flex-col" data-zerops-surface="release-change">
      {/* In the gutter, centred on the title's first line: the text keeps the column's edge. */}
      <span
        aria-hidden="true"
        className="absolute -start-3 top-2 size-1 rounded-full bg-muted-foreground/60"
      />
      <span className="flex min-w-0 items-baseline gap-3">
        {onOpenChange === undefined || change === null ? (
          <span className="min-w-0 flex-1 text-body wrap-break-word text-foreground">{title}</span>
        ) : (
          <span className="flex min-w-0 flex-1 text-body">
            <InlineButton
              className="max-w-full min-w-0 items-start"
              onClick={(event) => {
                onOpenChange(change, event.currentTarget);
              }}
              tone="plain"
            >
              <span className="min-w-0 text-start font-normal whitespace-normal wrap-break-word">
                {title}
              </span>
              {/* What opens says so at rest, at its end, as on everything that goes somewhere;
                  on the title's first line where a narrow column wraps it. */}
              <span aria-hidden="true" className="flex h-5 shrink-0 items-center">
                <ChevronRightIcon className="size-3.5 text-muted-foreground/60" />
              </span>
            </InlineButton>
          </span>
        )}
        {change === null ? null : (
          // The number the change kept from its Draft; a release names no phase of its own.
          <span className="shrink-0 text-line text-muted-foreground tabular-nums">
            {WORK_CARD_WORDS.number(change.number)}
          </span>
        )}
        {change !== null ? null : (
          // A commit no change landed has no other name: its id, out to its page.
          <span className="shrink-0 font-mono text-2xs text-muted-foreground tabular-nums">
            <GitBrowserLink to={gitCommitLink(at, entry.sha)} tone="muted">
              {entry.shortSha}
            </GitBrowserLink>
          </span>
        )}
      </span>
      {who === undefined ? null : (
        <Text truncate variant="note">
          {who}
        </Text>
      )}
    </li>
  );
}
