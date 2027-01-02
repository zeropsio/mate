/** The organization Git overview renders the shared project and repository decisions. */
import { CodeHelp } from "./github/CodeHelp";
import { oneOrMany } from "@t3tools/shared/listWords";
import {
  gitOverviewGroups,
  gitStandingNotice,
  codeStandingLine,
  codeStandingSentence,
} from "@t3tools/client-runtime/zerops";
import { formatStorageBytes } from "@t3tools/client-runtime/zerops/gitBrowse/home";
import { hqKeptGitQuestions, type KeptGitQuestionView } from "@t3tools/client-runtime/data";
import {
  organizationRepositories,
  type OrganizationRepositoriesRead,
} from "@t3tools/client-runtime/data/projections/project";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Atom } from "effect/reactivity";
import { FolderGit2Icon } from "lucide-react";
import { isChief } from "@t3tools/client-runtime/zerops/chief";
import { EmptyState } from "../ui/empty";
import { Failure } from "../ui/failure";
import { LogoTile } from "../ui/logo-tile";
import {
  GitProjectGroup,
  GitRepositoryRows,
  GitSetup,
  GitStandingBadge,
  gitGroupFacts,
  type GitGroup,
  type GitLinks,
} from "./GitProjectGroup";
import { SettingsBarEnd } from "../settings/SettingsBar";
import { SettingsRoutePage } from "../settings/SettingsRoutePage";
import { SettingsGroup, SettingsPageContainer } from "../settings/settingsLayout";
import { SettingsFind, SettingsViews } from "../settings/settingsParts";
import { MateFace } from "./primitives";
import { useEffect, useMemo, useState } from "react";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Loaded, Loading } from "../ui/loading";
import { PageHeader } from "../ui/page-header";
import { Text } from "../ui/text";
import { type KnownMateFace, useRecordedMateFaces } from "~/zerops/mateFaces";
import { useInventoryRead, useAccountTrouble } from "~/zerops/inventoryContext";
import { useHqAppDetailHold } from "~/zerops/useHqAppDetail";
import { useAccountDataOptional } from "~/zerops/ZeropsAccountData";
import { appBasePath } from "~/basePath";
import { useAddMate } from "~/zerops/newMate";
import { useCodeStandings, type CodeStandingView } from "~/zerops/useCodeStandings";
import { ZeropsRepositoryBrowser } from "./ZeropsRepositoryBrowser";
import { useMateNames, useProjectFlows } from "~/zerops/projectFlows";
import { useChangeOffers } from "~/zerops/useChangeOffers";
import { useZeropsRegistry } from "~/zerops/useZeropsRegistry";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import type { GitSearch } from "~/components/zerops/gitBrowser/gitSearch";
import {
  gitPageOverview,
  gitPageRepositories,
  gitPageState,
  type GitPageState,
} from "./ZeropsGitPage.logic";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { KeptCodeQuestion, useKeptCodeAnswer } from "./KeptCodeQuestion";
import { CodeStandingActions, CodeStandingBanner } from "./CodeStandingActions";
import { GitBrowserLink, useGitLinkProps } from "./gitBrowser/GitBrowserLink";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
} from "../WorkspaceBreadcrumb";

export type { GitPageState };

const NO_QUESTIONS = Atom.make<ReadonlyArray<KeptGitQuestionView>>([]);
const NO_LIST = Atom.make<OrganizationRepositoriesRead>({
  apps: {},
  complete: false,
  failure: null,
});

/** How long the list waits to stand whole before it shows what it has. */
const WHOLE_LIST_MS = 4_000;

/**
 * Whether the list still waits to stand whole: what each project offers this person and its
 * repositories come apart, and a list drawn as they come is built again under the reader's eyes.
 * Past the wait it shows what is read.
 */
function useHoldsList(reading: boolean): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!reading || late) return;
    const timer = setTimeout(() => setLate(true), WHOLE_LIST_MS);
    return () => clearTimeout(timer);
  }, [late, reading]);
  return reading && !late;
}

type OverviewProps = {
  readonly state: GitPageState;
  readonly search: GitSearch;
  readonly onSearchChange: (update: (current: GitSearch) => GitSearch, replace: boolean) => void;
  readonly standingOf: (appId: string) => CodeStandingView;
  readonly questions?: ReadonlyArray<KeptGitQuestionView>;
  readonly answer?:
    | ((view: KeptGitQuestionView, answer: "keep" | "delete") => Promise<void>)
    | undefined;
  readonly onAgain?: (() => void) | undefined;
  readonly onAddMate?: ((appId: string) => void) | undefined;
  readonly onDelete?: ((appId: string) => void) | undefined;
  readonly onReview?: ((appId: string) => void) | undefined;
  readonly onOpenProject?: ((appId: string) => void) | undefined;
  readonly mateByApp?:
    | ReadonlyMap<
        string,
        { readonly identity?: KnownMateFace | undefined; readonly chief: boolean }
      >
    | undefined;
  readonly repositoryHref?: ((appId: string, repo: string, view?: "changes") => string) | undefined;
  readonly onOpenRepository?: ((appId: string, repo: string, view?: "changes") => void) | undefined;
};

/** Find in the bar: the field keeps the person's edit while the address takes it. */
function GitOverviewFind({
  filter,
  onSearchChange,
}: Pick<OverviewProps, "onSearchChange"> & { readonly filter: string }) {
  const [text, setText] = useState(filter);
  const [previousFilter, setPreviousFilter] = useState(filter);
  if (filter !== previousFilter) {
    setPreviousFilter(filter);
    setText(filter);
  }
  return (
    <SettingsFind
      label="Find a project or repository"
      value={text}
      onChange={(nextFilter) => {
        setText(nextFilter);
        onSearchChange(
          ({ filter: _filter, ...current }) =>
            nextFilter === "" ? current : { ...current, filter: nextFilter },
          true,
        );
      }}
    />
  );
}

type GitTab = "all" | "open" | "kept";

function ZeropsGitOverview(props: OverviewProps) {
  const { state, search, onSearchChange, standingOf, questions = [] } = props;
  const { tab, filter, needle, overview, shown, failure, reading, empty, showingLastReadList } =
    gitPageOverview(
      state,
      search,
      (id) => standingOf(id).standing,
      questions.map(({ question }) => question),
    );
  const holding = useHoldsList(reading);
  const selectTab = (id: GitTab) => {
    onSearchChange(
      ({ tab: _tab, ...current }) => (id === "all" ? current : { ...current, tab: id }),
      false,
    );
  };
  const group = (project: GitGroup) => {
    const question = questions.find(({ question }) => question.appId === project.appId);
    return (
      <GitProjectGroup
        key={project.appId}
        group={project}
        view={standingOf(project.appId)}
        question={question}
        answer={
          question === undefined || props.answer === undefined
            ? undefined
            : (choice) => props.answer!(question, choice)
        }
        mate={props.mateByApp?.get(project.appId)}
        repositoryHref={props.repositoryHref}
        onOpenRepository={props.onOpenRepository}
        onOpenProject={
          props.onOpenProject === undefined ? undefined : () => props.onOpenProject!(project.appId)
        }
        onAddMate={() => props.onAddMate?.(project.appId)}
        onDelete={() => props.onDelete?.(project.appId)}
        onReview={() => props.onReview?.(project.appId)}
      />
    );
  };
  const searchable = !(
    state.kind === "unread" ||
    state.kind === "refused" ||
    empty === "organization"
  );
  const size =
    tab === "kept"
      ? overview.keptSize.complete
        ? `${formatStorageBytes(overview.keptSize.bytes)} billed as storage`
        : null
      : `${String(overview.repositories)} ${oneOrMany(overview.repositories, "repository", "repositories")}${overview.size.complete ? ` · ${formatStorageBytes(overview.size.bytes)}` : ""}`;
  return (
    <div className="contents" data-zerops-surface="git-overview">
      {searchable ? (
        <SettingsBarEnd>
          <GitOverviewFind filter={filter} onSearchChange={onSearchChange} />
        </SettingsBarEnd>
      ) : null}
      {state.kind === "refused" ? (
        <Failure
          size="page"
          cause={state.reason}
          mark={
            <LogoTile size="xl">
              <FolderGit2Icon />
            </LogoTile>
          }
        />
      ) : empty === "organization" ? (
        <Card>
          <EmptyState
            size="section"
            title="No code yet"
            mark={
              <LogoTile size="xl">
                <FolderGit2Icon />
              </LogoTile>
            }
            action={
              <Button size="sm" variant="secondary" render={<a href={`${appBasePath()}/zerops`} />}>
                Open Projects
              </Button>
            }
          >
            A project's repositories appear here once its first Mate is set up.
          </EmptyState>
        </Card>
      ) : (
        <>
          <SettingsViews<GitTab>
            label="Code"
            onChange={selectTab}
            value={tab}
            views={[
              { value: "all", label: "All projects" },
              {
                value: "open",
                label: "Open changes",
                count: holding ? undefined : overview.openChanges,
              },
              {
                value: "kept",
                label: "Kept code",
                count: holding ? undefined : overview.keptCount,
              },
            ]}
          >
            {state.kind === "read" && size !== null && !holding ? (
              <Text variant="meta">{size}</Text>
            ) : null}
          </SettingsViews>
          {failure === null ? null : (
            <Failure
              cause={failure}
              action={
                <Button size="sm" variant="secondary" onClick={props.onAgain}>
                  Read again
                </Button>
              }
            >
              {showingLastReadList ? "Showing the last read list." : undefined}
            </Failure>
          )}
          <Loaded
            reading={holding}
            standIn={
              <Card>
                <Loading
                  data-zerops-surface="git-reading"
                  height={480}
                  label="Projects and their repositories"
                  shape="area"
                />
              </Card>
            }
          >
            <div className="flex flex-col gap-12">
              {shown.waiting.map(group)}
              {shown.projects.map(group)}
              {shown.refusals.map(({ appId, name, reason }) => (
                <SettingsGroup
                  key={appId}
                  mark={<MateFace size={20} state="idle" tint="slate" />}
                  title={name}
                >
                  <div className="flex min-h-14 items-center px-5 py-2">
                    <Failure size="line" cause={reason} />
                  </div>
                </SettingsGroup>
              ))}
              {shown.kept.map(group)}
              {empty !== null ? (
                <Card>
                  <EmptyState size="list">
                    {empty === "filter"
                      ? `No project or repository matches “${needle}”.`
                      : empty === "open"
                        ? "No open changes."
                        : empty === "kept"
                          ? "No kept code."
                          : "No projects to show."}
                  </EmptyState>
                </Card>
              ) : null}
              {reading ? (
                <Card>
                  <Loading height={112} label="More projects and their repositories" shape="area" />
                </Card>
              ) : null}
            </div>
          </Loaded>
        </>
      )}
    </div>
  );
}

const STANDING_CARD = {
  off: { variant: "wash" as const },
  attention: { variant: "wash" as const, tone: "attention" as const },
  busy: { variant: "wash" as const, tone: "busy" as const },
  failed: { variant: "flat" as const, tone: "failed" as const },
  ok: { variant: "wash" as const },
};

/** A project's code and its standing, using the same rows and offers as the overview. */
function ProjectCode({
  appId,
  name,
  group,
  state,
  view,
  question: asked,
  answer,
  onAgain,
  onOpenProject,
  onAddMate,
  onDelete,
  onReview,
  repositoryHref,
  onOpenRepository,
}: GitLinks & {
  readonly appId: string;
  readonly name: string;
  readonly group?: GitGroup | undefined;
  readonly state: GitPageState;
  readonly view: CodeStandingView;
  readonly question?: KeptGitQuestionView | undefined;
  readonly answer?: ((choice: "keep" | "delete") => Promise<void>) | undefined;
  readonly onAgain?: (() => void) | undefined;
  readonly onOpenProject?: (() => void) | undefined;
  readonly onAddMate?: (() => void) | undefined;
  readonly onDelete?: (() => void) | undefined;
  readonly onReview?: (() => void) | undefined;
}) {
  const standing = group?.standing ?? view.standing;
  // Its deletion under way took the question with it.
  const question = standing.kind === "deleting" ? undefined : asked;
  // The question says itself what the project lacks.
  const line =
    question !== undefined
      ? undefined
      : (codeStandingSentence(name, standing) ??
        (standing.kind === "unread" ? codeStandingLine(standing)?.words : undefined));
  const notice = gitStandingNotice(standing);
  const banner = (presses?: React.ReactNode, lines?: React.ReactNode) => (
    <Card size="md" {...STANDING_CARD[notice?.tone ?? "off"]}>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <div className="flex min-w-0 max-w-2xl flex-col gap-1">
          {line === undefined ? null : <Text variant="description">{line}</Text>}
          {lines}
          {view.stopped === undefined ? null : <Failure size="line" cause={view.stopped} />}
        </div>
        {question === undefined ? (
          <CodeStandingActions
            name={name}
            view={view}
            emphasis
            onAddMate={onAddMate}
            onDelete={onDelete}
            onReview={onReview}
          />
        ) : (
          presses
        )}
      </div>
    </Card>
  );
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        help={<CodeHelp />}
        title={name}
        tag={<GitStandingBadge standing={standing} />}
        line={group?.listed ? gitGroupFacts(group) : undefined}
        trail={
          <WorkspaceBreadcrumb ariaLabel="Project code">
            <WorkspaceBreadcrumbItem>
              <GitBrowserLink to={{}} tone="muted">
                Code
              </GitBrowserLink>
            </WorkspaceBreadcrumbItem>
            <WorkspaceBreadcrumbSeparator />
            <WorkspaceBreadcrumbItem current>{name}</WorkspaceBreadcrumbItem>
          </WorkspaceBreadcrumb>
        }
        actions={
          <>
            {group === undefined ? null : (
              <GitSetup
                group={group}
                repositoryHref={repositoryHref}
                onOpenRepository={onOpenRepository}
              />
            )}
            {standing.kind !== "in-use" ? null : (
              <Button
                variant="secondary"
                size="sm"
                render={<a href={`${appBasePath()}/group/${encodeURIComponent(appId)}/settings`} />}
                onClick={(event) => {
                  if (
                    onOpenProject === undefined ||
                    event.button !== 0 ||
                    event.ctrlKey ||
                    event.metaKey ||
                    event.altKey ||
                    event.shiftKey
                  )
                    return;
                  event.preventDefault();
                  onOpenProject();
                }}
              >
                Open {name}
              </Button>
            )}
          </>
        }
      />
      {state.kind === "refused" ? (
        <Failure size="page" cause={state.reason} />
      ) : (
        <>
          {state.failure === null ? null : (
            <Failure
              cause={state.failure}
              action={
                <Button size="sm" variant="secondary" onClick={onAgain}>
                  Read again
                </Button>
              }
            />
          )}
          {standing.kind === "in-use" ? null : question === undefined ? (
            banner()
          ) : (
            <KeptCodeQuestion view={question} answer={answer} deletion={view.deletion}>
              {({ presses, lines }) => banner(presses, lines)}
            </KeptCodeQuestion>
          )}
          {group === undefined ? (
            state.failure === null ? (
              <Card>
                <Loading height={168} label="Repositories" shape="area" />
              </Card>
            ) : null
          ) : (
            <SettingsGroup title="Repositories" count={group.repositoryCount}>
              {group.repositories.length === 0 ? (
                <EmptyState size="list">
                  {name} has no code repository. Its setup files are under Setup.
                </EmptyState>
              ) : (
                <GitRepositoryRows
                  appId={appId}
                  repositories={group.repositories}
                  repositoryHref={repositoryHref}
                  onOpenRepository={onOpenRepository}
                />
              )}
            </SettingsGroup>
          )}
        </>
      )}
    </div>
  );
}

function ProjectCodeGone() {
  const git = useGitLinkProps({});
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Project"
        placeholder
        trail={
          <WorkspaceBreadcrumb ariaLabel="Project code">
            <WorkspaceBreadcrumbItem>
              <GitBrowserLink to={{}} tone="muted">
                Code
              </GitBrowserLink>
            </WorkspaceBreadcrumbItem>
            <WorkspaceBreadcrumbSeparator />
            <WorkspaceBreadcrumbItem current>Project</WorkspaceBreadcrumbItem>
          </WorkspaceBreadcrumb>
        }
      />
      <EmptyState
        size="page"
        title="This project is not here"
        mark={
          <LogoTile size="xl">
            <FolderGit2Icon />
          </LogoTile>
        }
        action={
          <Button variant="secondary" render={<a {...git} />}>
            Back to Code
          </Button>
        }
      >
        It was deleted or your access was removed.
      </EmptyState>
    </div>
  );
}

export function ZeropsGitPage() {
  const { activeOrganization } = useZeropsSession();
  const retryAccount = useAccountDataOptional()?.retry;
  const flow = useProjectFlows("every");
  const mateNames = useMateNames();
  const registry = useZeropsRegistry();
  const offersOf = useChangeOffers();
  const standingOf = useCodeStandings();
  const orgId = useAccountOrgId();
  const questions = useProjection(hqKeptGitQuestions, orgId, NO_QUESTIONS);
  const answer = useKeptCodeAnswer();
  const addMate = useAddMate();
  const inventory = useInventoryRead();
  const identities = useRecordedMateFaces();
  // Each project's face: its Chief's where it is one, else its first Mate's.
  const mateByApp = useMemo(() => {
    const mates = new Map<string, { identity?: KnownMateFace | undefined; chief: boolean }>();
    for (const project of inventory?.projects ?? []) {
      const appId = project.hq?.appId;
      if (appId == null || (project.hq?.kind !== "mate" && project.hq?.kind !== "devstage"))
        continue;
      const chief = isChief(project);
      if (mates.has(appId) && !chief) continue;
      mates.set(appId, { identity: identities[project.id], chief });
    }
    return mates;
  }, [inventory?.projects, identities]);
  const accountTrouble = useAccountTrouble();
  const navigate = useNavigate();
  const search = useSearch({ from: "/git" });
  // The list is one read of every application's repositories, taken once the page draws it and kept,
  // so that going back to it reads none again; the open project's detail is its own.
  const [listDrawn, setListDrawn] = useState(search.appId === undefined);
  if (!listDrawn && search.appId === undefined) setListDrawn(true);
  const list = useProjection(organizationRepositories, listDrawn ? orgId : null, NO_LIST);
  useHqAppDetailHold(
    registry.registry.groups.flatMap(({ groupId }) => (groupId === search.appId ? [groupId] : [])),
    "code",
  );
  const apps = useMemo(
    () =>
      registry.registry.groups.map((group) => {
        const groupFlow = flow.flows.get(group.groupId);
        const offers = offersOf(group.groupId);
        const changesFailure = groupFlow?.changesFailure;
        return {
          appId: group.groupId,
          name: group.name,
          read: offers?.read,
          readReason: offers?.why.read,
          changes: groupFlow?.changesKnown === true ? groupFlow.pullRequests : undefined,
          ...gitPageRepositories({
            appId: group.groupId,
            selected: group.groupId === search.appId,
            detail: {
              repositories: groupFlow?.repos,
              failure:
                flow.releaseFailures.get(group.groupId) ??
                (changesFailure === undefined
                  ? undefined
                  : { kind: "failed" as const, message: changesFailure }),
            },
            list,
          }),
        };
      }),
    [flow.flows, flow.releaseFailures, list, offersOf, registry.registry.groups, search.appId],
  );
  const readFailure = flow.readFailure ?? inventory?.error ?? undefined;
  const state = gitPageState({
    appsKnown: !registry.loading,
    apps,
    failure: readFailure,
    mateName: (projectId) => mateNames.get(projectId),
  });
  if (search.appId !== undefined && state.deniedAppIds?.has(search.appId)) {
    return (
      <SettingsRoutePage>
        <SettingsPageContainer>
          <ProjectCodeGone />
        </SettingsPageContainer>
      </SettingsRoutePage>
    );
  }
  const overviewApp =
    state.kind === "read" ? state.apps.find((app) => app.appId === search.appId) : undefined;
  const repository = overviewApp?.repositories.find((repo) => repo.name === search.repo);
  const selectedApp = apps.find((app) => app.appId === search.appId);
  const detailOpen = search.appId !== undefined && search.repo !== undefined;
  const projectOpen = search.appId !== undefined && search.repo === undefined;
  const projectState = gitPageState({
    appsKnown: !registry.loading,
    apps: selectedApp === undefined ? [] : [selectedApp],
    failure: readFailure,
    mateName: (projectId) => mateNames.get(projectId),
  });
  const selectedStanding = search.appId === undefined ? undefined : standingOf(search.appId);
  const projectGroup =
    search.appId === undefined
      ? undefined
      : gitOverviewGroups(
          projectState.kind === "read" ? projectState.apps : [],
          (id) => standingOf(id).standing,
          questions
            .map(({ question }) => question)
            .filter((question) => question.appId === search.appId),
        ).groups.find((group) => group.appId === search.appId);
  const projectQuestion = questions.find(({ question }) => question.appId === search.appId);
  const sentence =
    selectedStanding === undefined
      ? undefined
      : codeStandingSentence(selectedApp?.name ?? "Project", selectedStanding.standing);
  const readAgain = () => {
    retryAccount?.();
    accountTrouble?.retry();
  };
  const openChange = (appId: string, number: number) => {
    void navigate({
      to: "/change/$groupId/$number",
      params: { groupId: appId, number: String(number) },
    });
  };
  const deleteGroup = (appId: string) => {
    void navigate({
      to: "/projects/$projectKey/delete",
      params: { projectKey: appId },
      search: {},
    });
  };

  return (
    <SettingsRoutePage>
      <SettingsPageContainer width={detailOpen ? "full" : "page"}>
        {projectOpen && search.appId !== undefined && selectedStanding !== undefined ? (
          !registry.loading && selectedApp === undefined && projectGroup === undefined ? (
            <ProjectCodeGone />
          ) : (
            <ProjectCode
              appId={search.appId}
              name={selectedApp?.name ?? projectGroup?.name ?? "Project"}
              group={projectGroup}
              state={projectState}
              view={selectedStanding}
              question={projectQuestion}
              answer={
                projectQuestion === undefined || answer === undefined
                  ? undefined
                  : (choice) => answer(projectQuestion, choice)
              }
              onAgain={readAgain}
              repositoryHref={(appId, repo, view) =>
                `${appBasePath()}/git?${new URLSearchParams({ appId, repo, ...(view === undefined ? {} : { view }) })}`
              }
              onOpenRepository={(appId, repo, view) => {
                void navigate({
                  to: "/git",
                  search: { appId, repo, ...(view === undefined ? {} : { view }) },
                });
              }}
              onOpenProject={() => {
                void navigate({
                  to: "/group/$groupId/settings",
                  params: { groupId: search.appId! },
                });
              }}
              onAddMate={() => addMate(search.appId!)}
              onDelete={() => deleteGroup(search.appId!)}
              onReview={() => deleteGroup(search.appId!)}
            />
          )
        ) : null}
        {search.appId !== undefined && search.repo !== undefined ? (
          <ZeropsRepositoryBrowser
            key={`${activeOrganization?.id}:${search.appId}:${search.repo}`}
            allowed={offersOf(search.appId)?.read}
            accessReason={offersOf(search.appId)?.why.read}
            banner={
              selectedStanding === undefined ? undefined : (
                <CodeStandingBanner
                  sentence={sentence}
                  name={selectedApp?.name ?? "Project"}
                  view={selectedStanding}
                  onAddMate={() => addMate(search.appId!)}
                  onDelete={() => deleteGroup(search.appId!)}
                  onReview={() => deleteGroup(search.appId!)}
                  answer={
                    <GitBrowserLink to={{ appId: search.appId }}>Answer in Code</GitBrowserLink>
                  }
                />
              )
            }
            appId={search.appId}
            appsKnown={!registry.loading}
            appListed={selectedApp !== undefined}
            repositories={
              selectedApp?.repositories === undefined
                ? undefined
                : overviewApp?.repositories.map(({ name }) => name)
            }
            project={selectedApp?.name ?? "Project"}
            repository={repository}
            changesFailure={
              projectState.kind === "refused" ? undefined : (projectState.failure ?? undefined)
            }
            onReadChanges={readAgain}
            onOpenChange={(number) => openChange(search.appId!, number)}
            repo={search.repo}
            query={search}
            onBack={() => {
              void navigate({ to: "/git", search: {} });
            }}
            onNavigate={(query) => {
              void navigate({
                to: "/git",
                search: { appId: search.appId!, repo: search.repo!, ...query },
              });
            }}
          />
        ) : null}
        {detailOpen || projectOpen ? null : (
          <ZeropsGitOverview
            key={activeOrganization?.id ?? "unscoped"}
            search={search}
            onSearchChange={(update, replace) => {
              void navigate({ from: "/git", to: "/git", search: update, replace });
            }}
            onAgain={readAgain}
            standingOf={standingOf}
            mateByApp={mateByApp}
            onOpenProject={(appId) => {
              void navigate({ to: "/git", search: { appId } });
            }}
            questions={questions}
            answer={answer}
            onAddMate={addMate}
            onDelete={deleteGroup}
            onReview={deleteGroup}
            repositoryHref={(appId, repo, view) =>
              `${appBasePath()}/git?${new URLSearchParams({ appId, repo, ...(view === undefined ? {} : { view }) })}`
            }
            onOpenRepository={(appId, repo, view) => {
              void navigate({
                to: "/git",
                search: { appId, repo, ...(view === undefined ? {} : { view }) },
              });
            }}
            state={state}
          />
        )}
      </SettingsPageContainer>
    </SettingsRoutePage>
  );
}
