/**
 * Open changes held by the overview, one row each, under what the repository's state asks of the
 * person where it holds them up, with a way to their history.
 */
import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { LogoTile } from "~/components/ui/logo-tile";
import { GitPullRequestIcon } from "lucide-react";
import { Text } from "~/components/ui/text";
import { repoRelationship } from "@t3tools/client-runtime/zerops/repoState";
import { changeWorkTitle } from "@t3tools/client-runtime/zerops/work/workTitle";
import { ZeropsGitChangeRow } from "../ZeropsGitChangeRow";
import { repositoryChanges } from "../ZeropsRepositoryBrowser.logic";
import { PageRows } from "~/components/settingsNext/pageRows";
import { GitBrowserLink } from "./GitBrowserLink";
import { useRepoStanding } from "./repoStanding";
import type { GitRepoPageProps } from "./GitBrowseView";

export function GitRepoChanges({
  appId,
  project,
  repo,
  search,
  repository,
  changesFailure,
  onReadChanges,
  onOpenChange,
}: Pick<
  GitRepoPageProps,
  | "appId"
  | "project"
  | "repo"
  | "repository"
  | "changesFailure"
  | "onReadChanges"
  | "onOpenChange"
  | "search"
>) {
  const answer = repositoryChanges(repository);
  const changes = answer.kind === "read" ? answer.open : [];
  // HQ lists only the changes Mates opened: a pull request a person opened on GitHub is only there.
  const { connectedGithub } = repoRelationship(repository?.facts);
  const pulls = connectedGithub === null ? null : `https://github.com/${connectedGithub}/pulls`;
  const standing = useRepoStanding();
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {changesFailure === undefined ? (
        answer.kind === "read" && answer.stale ? (
          <Text variant="description">Showing the last read changes.</Text>
        ) : null
      ) : (
        <Failure
          size="line"
          role="alert"
          cause={changesFailure}
          action={
            <Button variant="ghost" size="sm" onClick={onReadChanges}>
              Read again
            </Button>
          }
        >
          {answer.kind === "read" && answer.stale ? "Showing the last read changes." : null}
        </Failure>
      )}
      {answer.kind === "unread" ? <EmptyState size="line">Changes not read yet.</EmptyState> : null}
      {standing === null && changes.length === 0 ? null : (
        <PageRows>
          {standing?.row}
          {changes.map((change) => (
            <ZeropsGitChangeRow
              key={change.pull.number}
              appId={appId}
              change={change}
              held={standing?.holds === true}
              title={changeWorkTitle(change.pull)}
              onOpen={
                onOpenChange === undefined ? undefined : () => onOpenChange(change.pull.number)
              }
            />
          ))}
        </PageRows>
      )}
      {changes.length > 0 ? null : answer.kind === "read" && !answer.stale ? (
        <Card variant="sheet">
          <EmptyState
            mark={
              <LogoTile size="xl">
                <GitPullRequestIcon />
              </LogoTile>
            }
            title="No open changes"
          >
            When a Mate of {project} opens a change{" "}
            {repo === "group" ? "on its setup" : `on ${repo}`}, it waits here for review.
          </EmptyState>
        </Card>
      ) : null}
      <Text render={<p />} variant="note">
        Merged changes are in{" "}
        <GitBrowserLink
          to={{
            appId,
            repo,
            ...(search.rev === undefined ? {} : { rev: search.rev }),
            view: "commits",
          }}
        >
          History
        </GitBrowserLink>
        .
        {pulls === null ? null : (
          <>
            {" "}
            Changes people open themselves stay{" "}
            <InlineButton render={<a href={pulls} rel="noreferrer" target="_blank" />}>
              on GitHub
            </InlineButton>
            .
          </>
        )}
      </Text>
    </div>
  );
}
