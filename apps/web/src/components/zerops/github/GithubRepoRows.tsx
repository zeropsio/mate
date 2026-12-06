/** A project's code rows link to each repository and say the state of its remote. */
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import { HQ_REMOTE_WRITE_VERB, hqOffer } from "@t3tools/shared/hqOffers";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { Link } from "@tanstack/react-router";
import { ChevronRightIcon, GitBranchIcon } from "lucide-react";
import { useState } from "react";
import { GitHubIcon } from "~/components/Icons";
import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { RealName } from "~/components/ui/real-name";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { useGitMirrorApps } from "~/zerops/useGitMirrorApps";
import { useGitTargetOperations } from "~/zerops/useGitTargetOperations";
import { useNowMs } from "~/zerops/useNowMs";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { GitBrowserLink, useGitLinkProps } from "../gitBrowser/GitBrowserLink";
import {
  mirrorAuthorityLine,
  repoState,
  type RepoPress,
  type RepoStateApps,
} from "../gitMirror.logic";
import { FixButton, RepositoryConnectDialog, StateWords, stateSays } from "./RepositoryUpkeep";
import { useRepoPress } from "./repoPress";
import { repositoryUpkeep } from "./repoUpkeep.logic";

/** The section as the project page holds it: the first connection and links to repositories. */
export function ProjectRepositories({
  groupId,
  groupName,
  repos,
}: {
  readonly groupId: string;
  readonly groupName: string;
  readonly repos: ReadonlyArray<RepoListEntry> | undefined;
}) {
  const git = useGitTargetOperations(groupId);
  const session = useZeropsSessionOptional();
  const now = useNowMs();
  const [connecting, setConnecting] = useState<string | null>(null);
  const needsApps = (repos ?? []).some(
    (entry) => entry.remote?.via === "app" && entry.remote.invalidSince !== null,
  );
  const mirror = useGitMirrorApps(needsApps);
  const writes = hqOffer(git.can, HQ_REMOTE_WRITE_VERB);
  return (
    <>
      <RepoRowsView
        admin={viewerOffers(session).connectGithub}
        apps={mirror.apps?.kind === "ready" ? mirror.apps : null}
        authority={mirrorAuthorityLine(writes)}
        now={now}
        onConnect={setConnecting}
        orgId={git.orgId}
        orgName={session?.activeOrganization?.name}
        project={groupId}
        repos={repos}
      />
      <RepositoryConnectDialog
        appId={groupId}
        project={groupName}
        repo={connecting}
        onClose={() => setConnecting(null)}
      />
    </>
  );
}

interface RepoRowsViewProps {
  readonly orgId: string | null;
  readonly project: string;
  readonly repos: ReadonlyArray<RepoListEntry> | undefined;
  readonly apps: RepoStateApps | null;
  readonly orgName: string | undefined;
  readonly now: number;
  readonly authority: string | null;
  readonly admin: boolean;
  readonly onConnect: (repo: string) => void;
  readonly pressOf?: (repo: string) => RepoPress;
}

export function RepoRowsView(props: RepoRowsViewProps) {
  const listed = props.repos?.filter((entry) => entry.name !== RECIPE_REPO);
  if (listed === undefined)
    return <Loading className="mx-2" count={3} label="Repositories" shape="rows" />;
  const someUnconnected = listed.some((entry) => entry.remote == null);
  return (
    <div className="grid" data-zerops-surface="git-remotes">
      <List className="grid" render={<ul />}>
        {listed.map((entry) => (
          <RepoRow entry={entry} key={entry.name} {...props} />
        ))}
      </List>
      {someUnconnected && props.authority !== null ? (
        <Text className="px-2 pt-1" render={<p />} variant="note">
          {props.authority}
        </Text>
      ) : null}
    </div>
  );
}

function RepoRow({
  entry,
  project,
  apps,
  orgId,
  orgName,
  now,
  authority,
  admin,
  onConnect,
  pressOf,
}: RepoRowsViewProps & { readonly entry: RepoListEntry }) {
  const pressState = useRepoPress(orgId, project, entry.name, entry);
  const held: RepoPress =
    pressState.kind === "working"
      ? pressState.press.kind === "connect"
        ? "connecting"
        : "disconnecting"
      : null;
  const press = pressOf?.(entry.name) ?? held;
  const state = repoState(entry, { apps, orgName, now, press });
  const writes = authority === null;
  const offered = repositoryUpkeep({
    remote: entry.remote,
    follows: entry.follows,
    canDelete: entry.canDelete,
    destination: state.destination,
    writes,
    press,
    actions: {},
    limit: false,
  });
  const to = { appId: project, repo: entry.name };
  const link = useGitLinkProps(to);
  const onGithub = state.destination?.href.startsWith("https://github.com/") === true;
  return (
    <Row
      control={
        <FixButton
          state={state}
          writes={writes}
          admin={admin}
          firstConnect={offered.includes("connect")}
          onConnect={() => onConnect(entry.name)}
          onFix={() => {}}
          onToken={() => {}}
          onSetUpGithub={() => {}}
          otherFix={
            <Button render={<a {...link} />} size="sm" variant="secondary">
              Open repository
            </Button>
          }
        />
      }
      lead={onGithub ? <GitHubIcon aria-hidden="true" /> : <GitBranchIcon aria-hidden="true" />}
      line={
        <>
          {state.destination === null ? null : (
            <>
              <InlineButton
                render={<a href={state.destination.href} rel="noreferrer" target="_blank" />}
                tone="muted"
              >
                <RealName>{state.destination.label}</RealName>
              </InlineButton>
              <span aria-hidden="true"> · </span>
            </>
          )}
          <StateWords state={state} />
        </>
      }
      lineWraps={stateSays(state)}
      render={<li />}
      size="sm"
      title={
        <GitBrowserLink to={to} tone="plain">
          <RealName>{entry.name}</RealName>
        </GitBrowserLink>
      }
    />
  );
}

/** One link to Code per repository. Upkeep remains on the Code tab. */
export function OverviewRepoRows({
  groupId,
  now,
  repos,
  apps,
  orgName,
}: {
  readonly groupId: string;
  readonly now: number;
  readonly repos: ReadonlyArray<RepoListEntry> | undefined;
  readonly apps: RepoStateApps | null;
  readonly orgName: string | undefined;
}) {
  const listed = repos?.filter((entry) => entry.name !== RECIPE_REPO);
  if (listed?.length === 0) {
    return (
      <Card data-zerops-surface="overview-code" size="sm" variant="slot">
        <Text render={<p />} variant="remark">
          No code yet. A Mate creates the repository with its first change.
        </Text>
      </Card>
    );
  }
  return (
    <Card size="rows" data-zerops-surface="overview-code">
      {listed === undefined ? (
        <Loading className="mx-2" count={2} label="Repositories" shape="rows" />
      ) : (
        <List className="grid divide-y divide-border" render={<ul />}>
          {listed.map((entry) => {
            const state = repoState(entry, { apps, orgName, now });
            return (
              <li key={entry.name}>
                <Row
                  line={
                    <>
                      {state.destination === null ? null : (
                        <>
                          <RealName>{state.destination.label}</RealName>
                          {" · "}
                        </>
                      )}
                      <StateWords state={state} />
                    </>
                  }
                  lineWraps
                  meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
                  pressable
                  render={
                    <Link
                      params={{ groupId }}
                      search={{ tab: "code" }}
                      to="/group/$groupId/settings"
                    />
                  }
                  size="sm"
                  title={<RealName>{entry.name}</RealName>}
                />
              </li>
            );
          })}
        </List>
      )}
    </Card>
  );
}
