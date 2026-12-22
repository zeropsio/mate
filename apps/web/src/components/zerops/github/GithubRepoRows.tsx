/** A project's code rows link to each repository and say the state of its remote. */
import { DoorButton } from "~/components/ui/opens";
import type { ZeropsProjectFlow } from "~/zerops/projectFlows";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { HQ_REMOTE_WRITE_VERB, hqOffer } from "@t3tools/shared/hqOffers";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { GitBranchIcon } from "lucide-react";
import { useState } from "react";
import { GitHubIcon } from "~/components/Icons";
import { InlineButton } from "~/components/ui/button";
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
import { mirrorAuthorityLine } from "../gitMirror.logic";
import {
  repoState,
  type RepoPress,
  type RepoStateApps,
} from "@t3tools/client-runtime/zerops/repoState";
import { FixButton, RepositoryConnectDialog, StateWords, stateSays } from "./RepositoryUpkeep";
import { useRepoPress } from "./repoPress";
import { repositoryUpkeep } from "./repoUpkeep.logic";

/** One repository of the project's flow. */
type RepoEntry = NonNullable<ZeropsProjectFlow["repos"]>[number];

/** The section as the project page holds it: the first connection and links to repositories. */
export function ProjectRepositoryRows({
  groupId,
  groupName,
  repos,
}: {
  readonly groupId: string;
  readonly groupName: string;
  readonly repos: ZeropsProjectFlow["repos"];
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
  readonly repos: ZeropsProjectFlow["repos"];
  readonly apps: RepoStateApps | null;
  readonly orgName: string | undefined;
  readonly now: number;
  readonly authority: string | null;
  readonly admin: boolean;
  readonly onConnect: (repo: string) => void;
  readonly pressOf?: (repo: string) => RepoPress;
}

/** The project's code before any: what will appear in its place. */
const NO_CODE = {
  title: "No code yet",
  line: "Each part's repository shows here once a Mate writes its first code",
} as const;

function RepoRowsView(props: RepoRowsViewProps) {
  const listed = props.repos?.filter((entry) => entry.name !== RECIPE_REPO);
  if (listed === undefined)
    return <Loading className="mx-2" count={3} label="Repositories" shape="rows" />;
  // Before any code, only the setup's repository: the place says what will stand here.
  if (listed.length === 0) return <Row line={NO_CODE.line} size="sm" title={NO_CODE.title} />;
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
}: RepoRowsViewProps & { readonly entry: RepoEntry }) {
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
  });
  const to = { appId: project, repo: entry.name };
  const link = useGitLinkProps(to);
  const onGithub = state.destination?.href.startsWith("https://github.com/") === true;
  return (
    <Row
      control={
        // Only a first connection is made here; any other fix on the repository's own page.
        state.fix === "connect" && offered.includes("connect") ? (
          <FixButton
            state={state}
            writes={writes}
            admin={admin}
            onConnect={() => onConnect(entry.name)}
            onFix={() => {}}
            onToken={() => {}}
            onSetUpGithub={() => {}}
          />
        ) : (
          <DoorButton className="-me-2.5" render={<a {...link} />} size="sm">
            Open repository
          </DoorButton>
        )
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
