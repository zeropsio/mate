import {
  settingsAccess,
  type CanonicalProjectFlow,
  type SettingsAccessKey,
  type SettingsAccessRead,
} from "@t3tools/client-runtime/data";
import {
  gitChangesStatus,
  gitOverview,
  type GitOverviewRepository,
} from "@t3tools/client-runtime/zerops";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { HQ_REMOTE_WRITE_VERB, hqOffer } from "@t3tools/shared/hqOffers";
import { Atom } from "effect/reactivity";
import { ChevronRightIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { MiddleTruncate } from "~/components/ui/middle-truncate";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { GitMirrorDialog } from "~/components/zerops/GitMirrorDialog";
import { repoState } from "~/components/zerops/gitMirror.logic";
import { useRepoPress } from "~/components/zerops/github/repoPress";
import { PAGE_TAB_BODY } from "~/components/zerops/project/pageLayout";
import type { ApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { useAccountDataOptional, useProjection } from "~/zerops/accountData";
import { useSettingsReadHost } from "~/zerops/accountSettingsReads";
import { useGitMirrorApps } from "~/zerops/useGitMirrorApps";
import { useGitTargetOperations } from "~/zerops/useGitTargetOperations";
import { useHeldHqAppDetail } from "~/zerops/useHqAppDetail";
import { useNowMs } from "~/zerops/useNowMs";
import { useMateNames } from "~/zerops/projectFlows";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

import type { RepositoryQuery } from "../settingsNext.logic";
import { RepositoryPageLink } from "../SettingsSubPage";
import {
  codePress,
  codeReaderLine,
  codeRowOpens,
  codeReaders,
  codeRepositories,
} from "./code.logic";
import { CodeRepoStatus } from "./CodeRepoStatus";
import { SettingsRepositoryPage } from "./SettingsRepositoryPage";

const UNREAD_ACCESS = Atom.make<SettingsAccessRead>({ projects: {}, stages: {} });

export function CodeSection({
  application,
  groupId,
  projectName,
  connectReturned = null,
  repo,
  query = {},
}: {
  readonly application: Pick<ApplicationPlaces, "flow" | "groupRead">;
  readonly groupId: string;
  readonly projectName: string | undefined;
  readonly connectReturned?: { readonly repo?: string | undefined } | null;
  /** The repository whose page in our Git stands in the column, and where in it (rule A). */
  readonly repo?: string | undefined;
  readonly query?: RepositoryQuery;
}) {
  const [connecting, setConnecting] = useState(connectReturned);
  const session = useZeropsSessionOptional();
  const mayManageGithub = viewerOffers(session).connectGithub;
  const git = useGitTargetOperations(groupId);
  const { orgId } = git;
  const canConnect = mayManageGithub && hqOffer(git.can, HQ_REMOTE_WRITE_VERB).kind === "allowed";
  const { flow, groupRead } = application;
  const { failure } = useHeldHqAppDetail(groupId);
  const retry = useAccountDataOptional()?.retry;
  const read = codeRepositories(groupRead, flow?.codeRepos ?? flow?.repos, failure !== null);
  const repos = read.kind === "rows" ? read.entries : undefined;
  const empty = repos?.length === 0;
  const stageIds =
    flow?.stageEnvironments
      .filter(({ target }) => target.kind === "git")
      .map(({ id }) => id)
      .join("\n") ?? "";
  const accessKey = useMemo<SettingsAccessKey | null>(
    () =>
      orgId === null || stageIds === ""
        ? null
        : { orgId, appId: groupId, projectIds: [], stageIds: stageIds.split("\n") },
    [orgId, groupId, stageIds],
  );
  const { stages } = useProjection(settingsAccess, accessKey, UNREAD_ACCESS);
  const access = useSettingsReadHost("access");
  useEffect(() => {
    if (accessKey !== null) return access?.demand(accessKey);
  }, [access, accessKey]);
  const readers = codeReaders(stages);
  const mirror = useGitMirrorApps(
    repos?.some((entry) => entry.remote?.via === "app" && entry.remote.invalidSince !== null) ??
      false,
  );
  const context = {
    apps: mirror.apps?.kind === "ready" ? mirror.apps : null,
    orgName: session?.activeOrganization?.name,
    now: useNowMs(repos?.some((entry) => entry.remote != null) ?? false),
  };
  // Each repository with the Mates' changes open on it, as our Git's own page lists them.
  const mateName = useMateNames();
  const changesKnown = flow?.changesKnown === true;
  const ours = useMemo(
    () =>
      new Map(
        (repos === undefined
          ? []
          : (gitOverview({
              apps: [
                {
                  appId: groupId,
                  name: projectName ?? "",
                  repositories: repos,
                  changes: changesKnown ? (flow?.pullRequests ?? []) : [],
                  coverage: changesKnown ? "complete" : "unread",
                },
              ],
              mateName: (projectId) => mateName.get(projectId),
            })[0]?.repositories ?? [])
        ).map((repository) => [repository.name, repository]),
      ),
    [changesKnown, flow?.pullRequests, groupId, mateName, projectName, repos],
  );
  const connectDialog =
    connecting === null ? null : (
      <GitMirrorDialog
        appId={groupId}
        appName={projectName ?? "this project's code"}
        key={connecting.repo}
        onClose={() => setConnecting(null)}
        repo={connecting.repo}
      />
    );
  const entry = repo === undefined ? undefined : repos?.find(({ name }) => name === repo);
  if (repo !== undefined) {
    const action = entry === undefined ? null : codePress(repoState(entry, context), canConnect);
    return (
      <>
        <SettingsRepositoryPage
          groupId={groupId}
          headActions={
            action === null ? null : (
              <Button onClick={() => setConnecting({ repo })} size="sm" variant="secondary">
                {action.kind === "connect" ? "Connect to GitHub…" : "Reconnect…"}
              </Button>
            )
          }
          listed={repos?.map(({ name }) => name)}
          projectName={projectName ?? "Project"}
          query={query}
          repo={repo}
          repository={ours.get(repo)}
        />
        {connectDialog}
      </>
    );
  }

  return (
    <div className={PAGE_TAB_BODY}>
      <Section
        aria-label="Repositories"
        className="w-full max-w-180"
        data-zerops-surface="project-code"
        size="page"
        title="Repositories"
      >
        <Card size="rows" variant={read.kind === "unavailable" || empty ? "slot" : undefined}>
          {read.kind === "unavailable" ? (
            <Row
              control={
                retry === undefined ? null : (
                  <Button onClick={retry} size="sm" variant="secondary">
                    Try again
                  </Button>
                )
              }
              controlStays
              title={<Failure cause="Repositories are unavailable." size="line" />}
            />
          ) : read.kind === "reading" ? (
            <Loading count={3} label="Repositories" shape="rows" />
          ) : empty ? (
            <EmptyState size="row">No code repository yet.</EmptyState>
          ) : (
            <List render={<ul />} rule={null}>
              {read.entries.map((entry) => (
                <CodeRow
                  canConnect={canConnect}
                  context={context}
                  entry={entry}
                  groupId={groupId}
                  key={entry.name}
                  onConnect={(repo) => setConnecting({ repo })}
                  orgId={orgId}
                  ours={ours.get(entry.name)}
                  readersLine={codeReaderLine(readers.get(entry.name))}
                />
              ))}
            </List>
          )}
        </Card>
        {connectDialog}
      </Section>
    </div>
  );
}

function CodeRow({
  canConnect,
  context,
  entry,
  groupId,
  onConnect,
  orgId,
  ours,
  readersLine,
}: {
  readonly canConnect: boolean;
  readonly context: Parameters<typeof repoState>[1];
  readonly entry: NonNullable<CanonicalProjectFlow["codeRepos"]>[number];
  readonly groupId: string;
  readonly onConnect: (repo: string) => void;
  readonly orgId: string | null;
  /** The repository as our Git lists it: the Mates' changes open on it. */
  readonly ours: GitOverviewRepository | undefined;
  readonly readersLine: string | undefined;
}) {
  const held = useRepoPress(orgId, groupId, entry.name, entry);
  const press =
    held.kind !== "working" ? null : held.press.kind === "connect" ? "connecting" : "disconnecting";
  const state = repoState(entry, context);
  const action = codePress(state, canConnect);
  const opens = codeRowOpens(gitChangesStatus(ours?.changes ?? []));
  return (
    <li>
      <Row
        control={
          action === null ? null : (
            <Button
              className="w-40"
              disabled={press !== null}
              onClick={() => onConnect(entry.name)}
              size="sm"
              variant="secondary"
            >
              {press === null ? null : <Spinner aria-hidden="true" />}
              {action.kind === "connect" ? "Connect to GitHub…" : "Reconnect…"}
            </Button>
          )
        }
        controlStays
        line={
          <CodeRepoStatus
            changes={opens.changes}
            readersLine={readersLine}
            state={press === null ? state : repoState(entry, { ...context, press })}
          />
        }
        lineUnderControl
        meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
        pressable
        render={<RepositoryPageLink groupId={groupId} query={opens.query} repo={entry.name} />}
        title={
          <Text render={<span />} variant="code">
            <MiddleTruncate value={entry.name} />
          </Text>
        }
      />
    </li>
  );
}
