/**
 * A commit's page: its message, who wrote it and when, its parents, and every file it changed
 * against its first parent with the file's counts — a list that jumps to the file's diff below.
 * Hunks come with the page while its budget lasts; a later file is read on press.
 */
import { DoorButton, InlineDoor } from "~/components/ui/opens";
import { oneOrMany } from "@t3tools/shared/listWords";
import type { GitBrowseView } from "@t3tools/client-runtime/data";
import type { GitCommit } from "@t3tools/shared/hqGitBrowse/commit";
import { useState, type MouseEvent } from "react";

import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { agoWords } from "@t3tools/shared/timeWords";
import { useGitBrowse, useGitBrowseReads } from "~/zerops/useGitBrowse";
import { Button, InlineButton } from "../../ui/button";
import { GitNoCommit, GitReadStopped } from "./GitAtCommit";
import type { GitRepoAt } from "./GitBrowserLink";
import type { GitBrowseSearch, GitRepoPageProps } from "./GitBrowseView";
import { GitChangedFiles, GitDiffFiles, type GitLaterHunks } from "./GitDiffFiles";
import { GitWhen } from "./GitWhen";
import { Text } from "~/components/ui/text";

const FULL_SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;

const plainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/** A link to another page of the repository: a plain click opens it here, any other as a link. */
function pageAnchor(
  to: GitBrowseSearch,
  { navigate, hrefOf }: Pick<GitRepoPageProps, "navigate" | "hrefOf">,
) {
  return {
    href: hrefOf(to),
    onClick: (event: MouseEvent) => {
      if (!plainClick(event)) return;
      event.preventDefault();
      navigate(to);
    },
  };
}

/** The commit's message and people, and the files it changed, each a jump to its diff. */
function GitCommitSummary({
  commit,
  navigate,
  hrefOf,
  onOpenChange,
  onJump,
}: Pick<GitRepoPageProps, "navigate" | "hrefOf" | "onOpenChange"> & {
  readonly commit: GitCommit;
  readonly onJump: (path: string) => void;
}) {
  const { copyToClipboard, isCopied } = useCopyToClipboard({ target: "commit id" });
  return (
    <div className="flex min-w-0 flex-col gap-4 pb-4">
      <header className="flex min-w-0 flex-col gap-2">
        <h2 className="text-emphasis font-medium break-words text-foreground">{commit.subject}</h2>
        {commit.body === "" ? null : (
          <Text className="break-words whitespace-pre-wrap" render={<p />} variant="description">
            {commit.body}
          </Text>
        )}
        {commit.messageCut ? (
          <Text render={<p />} variant="note">
            The message is longer than 64 KiB. Its end is not shown.
          </Text>
        ) : null}
        <Text
          className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"
          render={<div />}
          variant="note"
        >
          <span>
            <span className="text-foreground">{commit.authorName}</span>
            {" · "}
            <GitWhen at={commit.authoredAt}>
              {agoWords(commit.authoredAt, Date.now(), { style: "compact" })}
            </GitWhen>
          </span>
          {commit.committerName === commit.authorName ? null : (
            <span>
              {"Committed by "}
              <span className="text-foreground">{commit.committerName}</span>
              {" · "}
              <GitWhen at={commit.committedAt}>
                {agoWords(commit.committedAt, Date.now(), { style: "compact" })}
              </GitWhen>
            </span>
          )}
          <span className="flex items-center gap-1">
            {commit.parents.length === 0
              ? "The first commit"
              : oneOrMany(commit.parents.length, "Parent", "Parents")}
            {commit.parents.map((parent) => (
              <InlineButton
                key={parent}
                render={
                  <a {...pageAnchor({ rev: parent, view: "commit" }, { hrefOf, navigate })} />
                }
                tone="plain"
              >
                <Text variant="code">{parent.slice(0, 7)}</Text>
              </InlineButton>
            ))}
          </span>
          <span className="font-mono text-foreground">{commit.sha.slice(0, 7)}</span>
          <Button onClick={() => copyToClipboard(commit.sha)} size="sm" variant="ghost">
            {isCopied ? "Copied" : "Copy commit id"}
          </Button>
          <InlineDoor
            render={<a {...pageAnchor({ rev: commit.sha, view: "code" }, { hrefOf, navigate })} />}
          >
            Browse files
          </InlineDoor>
          {commit.change === undefined || onOpenChange === undefined ? null : (
            <DoorButton onClick={() => onOpenChange(commit.change!.number)} size="sm">
              Merged from change #{commit.change.number}
            </DoorButton>
          )}
        </Text>
        {commit.parents.length > 1 ? (
          <Text render={<p />} variant="note">
            Showing what it brought against its first parent.
          </Text>
        ) : null}
      </header>
      <GitChangedFiles
        files={commit.files}
        filesTruncated={commit.filesTruncated}
        onJump={onJump}
        totalFiles={commit.totalFiles}
      />
    </div>
  );
}

function CommitPage({
  appId,
  repo,
  sha,
  navigate,
  hrefOf,
  onOpenChange,
}: Pick<GitRepoPageProps, "appId" | "repo" | "navigate" | "hrefOf" | "onOpenChange"> & {
  readonly sha: string;
}) {
  const { view, again } = useGitBrowse({ appId, repo, read: "commit", params: { sha } }, true);
  const [asked, setAsked] = useState<ReadonlyArray<string>>([]);
  const laterReads = useGitBrowseReads(
    asked.map((path) => ({ appId, repo, read: "commit-file" as const, params: { sha, path } })),
    true,
  );
  const later = new Map<string, GitLaterHunks>(
    asked.flatMap((path, i) => {
      const read = laterReads.views[i];
      return read === undefined ? [] : [[path, read] as const];
    }),
  );
  if (view.state !== "known")
    return <PageState at={{ appId, repo }} view={view} onAgain={again} what="commit" />;
  const commit = view.answer;
  return (
    <GitDiffFiles
      className="h-[calc(100dvh-17.5rem)] min-h-96 overflow-auto"
      files={commit.files}
      later={later}
      onAgain={laterReads.again}
      onLoad={(path) => setAsked((current) => [...current, path])}
      renderHeader={(jump) => (
        <GitCommitSummary
          commit={commit}
          hrefOf={hrefOf}
          navigate={navigate}
          onJump={jump}
          onOpenChange={onOpenChange}
        />
      )}
      sha={commit.sha}
    />
  );
}

function PageState({
  at,
  view,
  onAgain,
  what,
}: {
  readonly at: GitRepoAt;
  readonly view: GitBrowseView<unknown>;
  readonly onAgain: () => void;
  readonly what: string;
}) {
  if (view.state === "known") return null;
  if (view.state === "unread")
    return (
      <Text render={<p />} variant="description" role="status">
        Reading the {what}…
      </Text>
    );
  return <GitReadStopped view={view} at={at} onAgain={onAgain} />;
}

export function GitCommitView({
  appId,
  repo,
  search,
  home,
  onHomeAgain,
  navigate,
  hrefOf,
  onOpenChange,
}: GitRepoPageProps) {
  // A full commit id is the page's commit; anything else is what the page's ref names now.
  const sha =
    search.rev !== undefined && FULL_SHA.test(search.rev)
      ? search.rev
      : home.state === "known"
        ? home.answer.sha
        : undefined;
  if (sha === undefined)
    return <PageState at={{ appId, repo }} view={home} onAgain={onHomeAgain} what="commit" />;
  if (sha === null) return <GitNoCommit pending={home.state === "known" && home.answer.pending} />;
  return (
    <CommitPage
      appId={appId}
      hrefOf={hrefOf}
      key={sha}
      navigate={navigate}
      onOpenChange={onOpenChange}
      repo={repo}
      sha={sha}
    />
  );
}
