import type { SettingsAccessKey } from "@t3tools/client-runtime/data";
import { placeReaders, type PlaceReaders } from "@t3tools/client-runtime/data/projections/place";
import {
  projectRepositories,
  repositoryLines,
  type ProjectRepositories,
  type RepositoryLine,
  type RepositoryReading,
} from "@t3tools/client-runtime/data/projections/project";
import {
  gitChangesStatus,
  gitOverview,
  type GitOverviewRepository,
} from "@t3tools/client-runtime/zerops";
import { listedStorage, repositoryStorage } from "@t3tools/client-runtime/zerops/gitBrowse/home";
import { Atom } from "effect/reactivity";
import { ChevronRightIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { MiddleTruncate } from "~/components/ui/middle-truncate";
import { Row } from "~/components/ui/row";
import { StatusMark } from "~/components/ui/status-mark";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { GitMirrorDialog } from "~/components/zerops/GitMirrorDialog";
import { PageBody } from "~/components/ui/page";
import type { ApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { useAccountDataOptional, useProjection } from "~/zerops/accountData";
import { useSettingsReadHost } from "~/zerops/accountSettingsReads";
import { useGitTargetOperations } from "~/zerops/useGitTargetOperations";
import { useHeldHqAppDetail } from "~/zerops/useHqAppDetail";
import { useDraftMarks } from "~/zerops/useMarkedLine";
import { useNowMs } from "~/zerops/useNowMs";
import { useMateNames } from "~/zerops/projectFlows";
import { UNREAD_REPOSITORY_LINES } from "~/zerops/projectDoor";

import type { RepositoryQuery } from "../settingsNext.logic";
import { RepositoryPageLink } from "../SettingsSubPage";
import { RepositoryWords } from "./RepositoryWords";
import { codeRowLine, codeRowOpens, codeRepositories } from "./code.logic";
import { SettingsRepositoryPage } from "./SettingsRepositoryPage";

const UNREAD_READERS = Atom.make<PlaceReaders>({ stages: {}, repositories: {} });
const UNREAD_REPOSITORIES = Atom.make<ProjectRepositories>({
  all: undefined,
  shown: undefined,
  onGithub: undefined,
});

export function CodeSection({
  application,
  groupId,
  projectName,
  connectReturned = null,
  repo,
  query = {},
}: {
  readonly application: Pick<ApplicationPlaces, "flow">;
  readonly groupId: string;
  readonly projectName: string | undefined;
  readonly connectReturned?: { readonly repo?: string | undefined } | null;
  /** The repository whose page in our Git stands in the column, and where in it (rule A). */
  readonly repo?: string | undefined;
  readonly query?: RepositoryQuery;
}) {
  const [connecting, setConnecting] = useState(connectReturned);
  const { orgId } = useGitTargetOperations(groupId);
  const { flow } = application;
  const { failure } = useHeldHqAppDetail(groupId);
  const retry = useAccountDataOptional()?.retry;
  const { shown } = useProjection(
    projectRepositories,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD_REPOSITORIES,
  );
  const read = codeRepositories(shown, failure !== null);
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
  const readers = useProjection(placeReaders, accessKey, UNREAD_READERS);
  const access = useSettingsReadHost("access");
  useEffect(() => {
    if (accessKey !== null) return access?.demand(accessKey);
  }, [access, accessKey]);
  const now = useNowMs(repos?.some((entry) => entry.remote != null) ?? false);
  const lines = useProjection(
    repositoryLines,
    orgId === null ? null : { orgId, appId: groupId, now },
    UNREAD_REPOSITORY_LINES,
  );
  const lineOf = new Map(lines.lines.map((line, index) => [line.name, { line, index }]));
  const ordered = repos?.toSorted(
    (left, right) =>
      (lineOf.get(left.name)?.index ?? Infinity) - (lineOf.get(right.name)?.index ?? Infinity),
  );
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
  // The repository's own head owns its connection: its state line's fix and its ⋯ menu.
  if (repo !== undefined) {
    return (
      <SettingsRepositoryPage
        groupId={groupId}
        listed={repos?.map(({ name }) => name)}
        projectName={projectName ?? "Project"}
        query={query}
        repo={repo}
        repository={ours.get(repo)}
      />
    );
  }

  return (
    <PageBody>
      <Section
        aria-label="Repositories"
        {...(repos === undefined ? {} : { count: repos.length })}
        data-zerops-surface="project-code"
        line={lines.together}
        title="Repositories"
      >
        <Card size="rows">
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
              {(ordered ?? []).map((entry) => (
                <CodeRow
                  entry={entry}
                  groupId={groupId}
                  key={entry.name}
                  line={lineOf.get(entry.name)?.line}
                  onFix={() => setConnecting({ repo: entry.name })}
                  ours={ours.get(entry.name)}
                  readersLine={readers.repositories[entry.name]}
                  together={lines.together !== undefined}
                />
              ))}
            </List>
          )}
        </Card>
        {connectDialog}
      </Section>
    </PageBody>
  );
}

/**
 * One press, the card's width: the row opens its repository's page, whose head offers its upkeep.
 * A connection to GitHub that stopped and that the reader may mend has its own press at the row's
 * end, Reconnect GitHub, so the line that says it stopped is never without its way out.
 */
function CodeRow({
  entry,
  groupId,
  line,
  onFix,
  ours,
  readersLine,
  together,
}: {
  readonly entry: RepositoryReading;
  readonly groupId: string;
  /** Its line as `repositoryLines` says it. */
  readonly line: RepositoryLine | undefined;
  /** Opens this repository's GitHub picker, where its connection is mended. */
  readonly onFix: () => void;
  /** The repository as our Git lists it: the Mates' changes open on it. */
  readonly ours: GitOverviewRepository | undefined;
  readonly readersLine: string | undefined;
  readonly together: boolean;
}) {
  const changes = ours?.changes ?? [];
  const marks = useDraftMarks(changes.length === 0 ? undefined : groupId);
  const opens = codeRowOpens(gitChangesStatus(changes, marks));
  const storage = repositoryStorage(listedStorage(entry));
  const { tone, text } = codeRowLine({
    line,
    together,
    storage,
    changes: opens.changes,
    readersLine,
  });
  const words = (
    <RepositoryWords destination={line?.destination} href={line?.destinationHref} text={text} />
  );
  const reconnect = line?.fix?.kind === "reconnect" && line.fix.offered ? line.fix : undefined;
  return (
    <li className="relative">
      <Row
        control={
          reconnect === undefined ? undefined : (
            // Over the row's own press, which opens the repository's page.
            <span className="relative z-10 flex">
              <Button onClick={onFix} size="sm" variant="secondary">
                {reconnect.label}
              </Button>
            </span>
          )
        }
        line={
          text === "" ? undefined : tone === undefined ? (
            words
          ) : (
            <StatusMark state={{ word: words, tone }} />
          )
        }
        lineWraps
        meta={
          <>
            {storage.size === null ? null : (
              <Text render={<span />} variant="meta">
                {storage.size}
              </Text>
            )}
            <ChevronRightIcon aria-hidden="true" className="size-4" />
          </>
        }
        title={
          <InlineButton
            className="min-w-0 max-w-full after:absolute after:inset-0"
            render={<RepositoryPageLink groupId={groupId} query={opens.query} repo={entry.name} />}
            tone="plain"
          >
            <Text render={<span />} variant="code">
              <MiddleTruncate value={entry.name} />
            </Text>
          </InlineButton>
        }
      />
    </li>
  );
}
