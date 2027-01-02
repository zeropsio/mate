/** A project's code rows link to each repository's page and say what is wrong with its remote. */
import { CodeHelp } from "./CodeHelp";
import { GITHUB_DISCONNECTED } from "@t3tools/client-runtime/zerops/standingTable";
import type { ZeropsProjectFlow } from "~/zerops/projectFlows";
import { RECIPE_REPO, SETUP_FILES } from "@t3tools/shared/recipeRepo";
import { ChevronRightIcon, GitBranchIcon } from "lucide-react";
import { useState } from "react";
import { GitHubIcon } from "~/components/Icons";
import { PageRow, PageRows, RowOpens, RowSeat } from "~/components/settingsNext/pageRows";
import { RepositoryPageLink } from "~/components/settingsNext/SettingsSubPage";
import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { LogoTile } from "~/components/ui/logo-tile";
import { Section } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { useGitMirrorApps } from "~/zerops/useGitMirrorApps";
import { useGitTargetOperations } from "~/zerops/useGitTargetOperations";
import { useNowMs } from "~/zerops/useNowMs";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import {
  githubDisconnected,
  onGithub,
  repoState,
  type RepoPress,
  type RepoStateApps,
} from "@t3tools/client-runtime/zerops/repoState";
import { FixButton, RepositoryConnectDialog, StateWords } from "./RepositoryUpkeep";
import { useRepoPress } from "./repoPress";
import { repositoryUpkeep } from "./repoUpkeep.logic";

/** One repository of the project's flow. */
type RepoEntry = NonNullable<ZeropsProjectFlow["repos"]>[number];

/**
 * The project page's Code: a row per repository, its mark (GitHub where it is kept there), its
 * name, and what is wrong with its GitHub link on its line, with its first connection's or its
 * reconnection's press; every other fix is on the repository's page, which the row opens (on its
 * open changes, where the Mates have some there). The setup files are no code of the project's: they
 * open from the section's head, never from a row. While unread its rows' room is held; with no code
 * yet there is no section.
 */
export function ProjectCode({
  groupId,
  groupName,
  repos,
  changed,
}: {
  readonly groupId: string;
  readonly groupName: string | undefined;
  readonly repos: ZeropsProjectFlow["repos"];
  /** The repositories the Mates' open changes touch: their rows open on those changes. */
  readonly changed: ReadonlySet<string>;
}) {
  const git = useGitTargetOperations(groupId);
  const session = useZeropsSessionOptional();
  const now = useNowMs();
  const [connecting, setConnecting] = useState<string | null>(null);
  const needsApps = (repos ?? []).some(
    (entry) =>
      entry.connection === undefined &&
      entry.remote?.via === "app" &&
      entry.remote.invalidSince !== null,
  );
  const mirror = useGitMirrorApps(needsApps);
  const listed = repos?.filter((entry) => entry.name !== RECIPE_REPO);
  if (listed !== undefined && listed.length === 0) return null;
  const props: RepoRowsProps = {
    changed,
    apps: mirror.apps?.kind === "ready" ? mirror.apps : null,
    authority: git.authority,
    groupId,
    now,
    onConnect: setConnecting,
    orgId: git.orgId,
    orgName: session?.activeOrganization?.name,
  };
  return (
    <Section
      action={
        repos?.some((entry) => entry.name === RECIPE_REPO) === true ? (
          <Button
            className="-me-2.5"
            render={<RepositoryPageLink groupId={groupId} repo={RECIPE_REPO} />}
            size="sm"
            variant="ghost-muted"
          >
            {SETUP_FILES}
            <ChevronRightIcon aria-hidden="true" />
          </Button>
        ) : undefined
      }
      data-zerops-surface="project-repositories"
      help={<CodeHelp />}
      title="Code"
    >
      <PageRows data-zerops-surface="git-remotes">
        {listed === undefined ? (
          <div aria-busy="true">
            <PageRow lead={<RowSeat />} title={<Skeleton className="h-4 w-48" />} />
          </div>
        ) : (
          listed.map((entry) => <RepoRow entry={entry} key={entry.name} {...props} />)
        )}
      </PageRows>
      {listed?.some((entry) => entry.remote == null) === true && git.authority !== null ? (
        <Text render={<p />} variant="note">
          {git.authority}
        </Text>
      ) : null}
      {groupName === undefined ? null : (
        <RepositoryConnectDialog
          appId={groupId}
          project={groupName}
          repo={connecting}
          onClose={() => setConnecting(null)}
        />
      )}
    </Section>
  );
}

interface RepoRowsProps {
  readonly changed: ReadonlySet<string>;
  readonly orgId: string | null;
  readonly groupId: string;
  readonly apps: RepoStateApps | null;
  readonly orgName: string | undefined;
  readonly now: number;
  readonly authority: string | null;
  readonly onConnect: (repo: string) => void;
}

function RepoRow({
  entry,
  groupId,
  apps,
  orgId,
  orgName,
  now,
  authority,
  onConnect,
  changed,
}: RepoRowsProps & { readonly entry: RepoEntry }) {
  const pressState = useRepoPress(orgId, groupId, entry.name, entry);
  const press: RepoPress =
    pressState.kind === "working"
      ? pressState.press.kind === "connect"
        ? "connecting"
        : "disconnecting"
      : null;
  const state = repoState(entry, { apps, orgName, now, press });
  const writes = authority === null;
  const offered = repositoryUpkeep({
    remote: entry.remote,
    follows: entry.follows,
    canDelete: entry.canDelete,
    destination: state.destination,
    offers: state.offers,
    writes,
    press,
    actions: {},
  });
  // Only a first connection, or a reconnection, is made here; any other fix on its own page.
  const fix =
    (state.fix === "connect" && offered.includes("connect")) || state.fix === "reconnect" ? (
      <FixButton
        state={state}
        writes={writes}
        admin={false}
        onConnect={() => onConnect(entry.name)}
        onFix={() => {}}
        onToken={() => {}}
        onSetUpGithub={() => {}}
      />
    ) : undefined;
  return (
    <PageRow
      end={<RowOpens />}
      fix={fix}
      lead={<LogoTile>{onGithub(state) ? <GitHubIcon /> : <GitBranchIcon />}</LogoTile>}
      line={
        state.tone === "ok" ? undefined : githubDisconnected(state) ? (
          // Why, and what waits for it, on the repository's page.
          <>
            <Dot className="me-1.5 align-middle" tone="warning" />
            {GITHUB_DISCONNECTED}
          </>
        ) : (
          <StateWords state={state} />
        )
      }
      render={
        <RepositoryPageLink
          groupId={groupId}
          query={changed.has(entry.name) ? { view: "changes" } : {}}
          repo={entry.name}
        />
      }
      title={entry.name}
    />
  );
}
