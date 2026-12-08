/**
 * A repository's history, or a path's, at the commit the page's branch, tag or commit names: the
 * newest commit first, under each day's heading, 100 at a time. Every page continues the list the
 * first started at, so a branch moving meanwhile never reorders it. A commit a change merged links
 * to that change's review by its title.
 */
import { LegendList } from "@legendapp/list/react";
import type { GitBrowseView as GitBrowseState } from "@t3tools/client-runtime/data";
import { historyRows, type HistoryRow } from "@t3tools/client-runtime/zerops/gitBrowse/log";
import type { GitLog, GitLogItem } from "@t3tools/shared/hqGitBrowse/log";
import { useMemo, useState, type MouseEvent } from "react";
import { appBasePath } from "~/basePath";
import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { agoWords } from "@t3tools/shared/timeWords";
import { useGitBrowseReads } from "~/zerops/useGitBrowse";
import { GitNoCommit, GitReadStopped } from "./GitAtCommit";
import type { GitRepoAt } from "./GitBrowserLink";
import type { GitBrowseSearch, GitRepoPageProps } from "./GitBrowseView";
import { refChangeTitle, type PickerChange } from "./GitRefPicker.logic";
import { GitWhen } from "./GitWhen";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";

const ROW_HEIGHT = 55;
const DAY_HEIGHT = 32;
const END_HEIGHT = 48;
const DAY = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const dayOf = (at: string) => `Commits on ${DAY.format(new Date(at))}`;

const plainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/** A link inside the repository: its address for a new tab, the page's own navigation on a click. */
function RepoLink({
  to,
  hrefOf,
  navigate,
  tone,
  children,
}: Pick<GitRepoPageProps, "hrefOf" | "navigate"> & {
  readonly to: GitBrowseSearch;
  readonly tone?: "default" | "muted";
  readonly children: string;
}) {
  return (
    <InlineButton
      tone={tone}
      render={
        <a
          href={hrefOf(to)}
          onClick={(event) => {
            if (!plainClick(event)) return;
            event.preventDefault();
            navigate(to);
          }}
        />
      }
    >
      {children}
    </InlineButton>
  );
}

/** One commit of a list: its subject, author, time, change, short id and a way to its files. */
export function CommitRow({
  item,
  changes,
  appId,
  repo,
  hrefOf,
  navigate,
  onOpenChange,
}: Pick<GitRepoPageProps, "appId" | "repo" | "hrefOf" | "navigate" | "onOpenChange"> & {
  readonly item: GitLogItem;
  readonly changes: ReadonlyArray<PickerChange>;
}) {
  const change = item.change;
  const title = refChangeTitle(item, changes);
  return (
    <div className="flex min-w-0 items-center gap-3 border-b border-rule px-4 py-2">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="truncate text-body text-foreground">{item.subject}</p>
        <Text className="flex min-w-0 flex-wrap items-center gap-x-2" render={<p />} variant="note">
          <span>{item.authorName}</span>
          <GitWhen at={item.committedAt}>
            {agoWords(item.committedAt, Date.now(), { style: "compact" })}
          </GitWhen>
          {change === undefined ? null : (
            <InlineButton
              render={
                <a
                  href={`${appBasePath()}/change/${encodeURIComponent(appId)}/${encodeURIComponent(repo)}/${change.number}`}
                  onClick={(event) => {
                    if (onOpenChange === undefined || !plainClick(event)) return;
                    event.preventDefault();
                    onOpenChange(change.number);
                  }}
                />
              }
            >
              {title ?? `Change #${change.number}`}
            </InlineButton>
          )}
        </Text>
      </div>
      <span className="shrink-0 font-mono text-caption">
        <RepoLink
          to={{ rev: item.sha, view: "commit" }}
          hrefOf={hrefOf}
          navigate={navigate}
          tone="muted"
        >
          {item.sha.slice(0, 7)}
        </RepoLink>
      </span>
      <span className="shrink-0 text-caption">
        <RepoLink to={{ rev: item.sha, view: "code" }} hrefOf={hrefOf} navigate={navigate}>
          Browse files
        </RepoLink>
      </span>
    </div>
  );
}

/** How the list ends: still reading, a page that failed, more to show, or why it stops where it does. */
function ListEnd({
  at,
  last,
  path,
  onMore,
  onAgain,
}: {
  readonly at: GitRepoAt;
  readonly last: GitBrowseState<GitLog> | undefined;
  readonly path: string;
  readonly onMore: (cursor: string) => void;
  readonly onAgain: () => void;
}) {
  if (last === undefined) return null;
  if (last.state === "unread")
    return <Loading className="mx-4 my-3" count={3} label="The history" shape="lines" />;
  if (last.state !== "known")
    return (
      <div className="px-4 py-3">
        <GitReadStopped view={last} at={at} onAgain={onAgain} />
      </div>
    );
  const page = last.answer;
  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      {page.next === null ? null : (
        <div>
          <Button variant="secondary" size="sm" onClick={() => onMore(page.next!)}>
            Show more
          </Button>
        </div>
      )}
      {page.next === null && page.addsPath ? (
        <Text render={<p />} variant="note">
          History before a rename is not followed.
        </Text>
      ) : null}
      {page.stopped ? (
        <Text render={<p />} variant="note">
          The history shown here stops after 10,000 commits. Clone the repository to read the rest.
        </Text>
      ) : null}
      {page.next === null && page.items.length === 0 && path !== "" ? (
        <EmptyState size="line">No commits changed {path}.</EmptyState>
      ) : null}
    </div>
  );
}

/** A short list's own height, so its box ends where its rows do. */
const listHeight = (rows: ReadonlyArray<HistoryRow>) =>
  rows.reduce((sum, row) => sum + (row.kind === "day" ? DAY_HEIGHT : ROW_HEIGHT), END_HEIGHT);

function HistoryAt(props: GitRepoPageProps & { readonly sha: string }) {
  const { appId, repo, sha, search, repository } = props;
  const path = search.path ?? "";
  // "Show more" pages of this list; another commit or path starts from its first page.
  const of = `${sha}\n${path}`;
  const [more, setMore] = useState<{
    readonly of: string;
    readonly cursors: ReadonlyArray<string>;
  }>({ of: "", cursors: [] });
  const cursors = more.of === of ? more.cursors : [];
  const { views, again } = useGitBrowseReads(
    [undefined, ...cursors].map((cursor) => ({
      appId,
      repo,
      read: "log" as const,
      params: {
        sha,
        ...(path === "" ? {} : { path }),
        ...(cursor === undefined ? {} : { cursor }),
      },
    })),
    true,
  );
  const items = useMemo(
    () => views.flatMap((view) => (view.state === "known" ? view.answer.items : [])),
    [views],
  );
  const rows = useMemo(() => historyRows(items, dayOf), [items]);
  const changes = useMemo(
    () => (repository?.changes ?? []).map(({ pull }) => pull),
    [repository?.changes],
  );
  const renderRow = (row: HistoryRow) =>
    row.kind === "day" ? (
      <Text className="px-4 pt-3 pb-1" render={<h3 />} variant="label">
        {row.day}
      </Text>
    ) : (
      <CommitRow {...props} item={row.item} changes={changes} />
    );
  return (
    <section aria-label="History" className="flex min-w-0 flex-col gap-2">
      {path === "" ? null : (
        <h2 className="min-w-0 break-all text-emphasis font-medium text-foreground">
          History of <Text variant="code">{path}</Text>
        </h2>
      )}
      <Card variant="flat">
        <LegendList<HistoryRow>
          data={rows}
          keyExtractor={(row) => row.key}
          getItemType={(row) => row.kind}
          renderItem={({ item }) => renderRow(item)}
          estimatedItemSize={ROW_HEIGHT}
          drawDistance={ROW_HEIGHT * 10}
          // The list scrolls in its own box below the frame; a short list is only as tall as itself.
          style={{ height: `min(70dvh, ${listHeight(rows)}px)` }}
          ListFooterComponent={
            <ListEnd
              at={{ appId, repo }}
              last={views.at(-1)}
              path={path}
              onAgain={again}
              onMore={(cursor) => setMore({ of, cursors: [...cursors, cursor] })}
            />
          }
        />
      </Card>
    </section>
  );
}

export function GitCommitsView(props: GitRepoPageProps) {
  const { home, onHomeAgain } = props;
  if (home.state === "known")
    return home.answer.sha === null ? (
      <GitNoCommit pending={home.answer.pending} />
    ) : (
      <HistoryAt {...props} sha={home.answer.sha} />
    );
  if (home.state === "unread") return <Loading count={3} label="The repository" shape="lines" />;
  return (
    <GitReadStopped
      view={home}
      at={{ appId: props.appId, repo: props.repo }}
      onAgain={onHomeAgain}
    />
  );
}
