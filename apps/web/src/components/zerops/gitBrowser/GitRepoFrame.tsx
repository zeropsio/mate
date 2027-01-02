/**
 * Every page of a repository stands in this frame: its one line (the way back, its name, Clone and
 * Download), then its first line (which branch, tag or commit the pages read, the pages' tabs, its
 * way to GitHub and its menu), then what its state asks of the person, as a row.
 */
import { CodeHelp } from "../github/CodeHelp";
import type { GitBrowseView as GitBrowseState } from "@t3tools/client-runtime/data";
import type { GitHome, GitHomeAbout } from "@t3tools/shared/hqGitBrowse/home";
import type { ReactElement, ReactNode } from "react";
import { oneOrMany } from "@t3tools/shared/listWords";
import { RECIPE_REPO, SETUP_FILES } from "@t3tools/shared/recipeRepo";
import {
  ArrowUpRightIcon,
  Code2Icon,
  GitCompareArrowsIcon,
  GitPullRequestIcon,
  HistoryIcon,
  SearchIcon,
} from "lucide-react";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
} from "~/components/WorkspaceBreadcrumb";
import { Button } from "~/components/ui/button";
import { PageHeader } from "~/components/ui/page-header";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Card } from "~/components/ui/card";
import { Fact, Facts } from "~/components/ui/facts";
import { Loading } from "~/components/ui/loading";
import { Skeleton } from "~/components/ui/skeleton";
import { LogoTile } from "~/components/ui/logo-tile";
import { SectionHeader } from "~/components/ui/section";
import {
  Tab,
  TabCount,
  TabLabel,
  TabPress,
  TabStrip,
  useTabFolded,
} from "~/components/ui/tab-strip";
import { agoWords } from "@t3tools/shared/timeWords";
import { GitTokenGuide } from "../GitTokenGuide";
import { ZeropsGitCredentials } from "../ZeropsGitCredentials";
import { GitArchiveButton, useGitArchive } from "./GitArchiveButton";
import { GIT_VIEW_TABS, type GitView } from "./GitBrowseView";
import { GitRefPicker } from "./GitRefPicker";
import { GitWhen } from "./GitWhen";
import { GitStorageFigure } from "./GitStorageFigure";
import { RepositoryUpkeep, type RepoStanding } from "../github/RepositoryUpkeep";
import { GitHomeAgain } from "./GitAtCommit";
import { RepoStandingContext } from "./repoStanding";
import type { PickerChange } from "./GitRefPicker.logic";
import { Text } from "~/components/ui/text";
import { GitBrowserLink } from "./GitBrowserLink";
import { InPhoneBar } from "../system/PhoneBar";
import { GitHubIcon } from "~/components/Icons";
import { PageRow, PageRows } from "~/components/settingsNext/pageRows";

/** Facts supplied by the held home read; storage keeps its own existing control. */
export function GitRepoFacts({
  about,
  storage,
  reading = false,
}: {
  readonly about: GitHomeAbout | null;
  readonly storage: ReactNode;
  /** While the repository's home is read its facts keep their place, so the storage under them stays put. */
  readonly reading?: boolean;
}) {
  return (
    <Card size="md" variant="sheet">
      <div className="flex min-w-0 flex-col gap-4">
        <SectionHeader level={3} size="panel" title="About" />
        {about === null ? (
          reading ? (
            <Loading label="Reading the repository" shape="rows">
              <Facts>
                {["Updated", "Branches", "Tags"].map((label) => (
                  <Fact key={label} label={label}>
                    <Skeleton className="h-4 w-10" still surface="card" />
                  </Fact>
                ))}
              </Facts>
            </Loading>
          ) : null
        ) : (
          <>
            <Facts>
              <Fact label="Updated">
                <GitWhen at={about.updatedAt}>
                  {agoWords(about.updatedAt, Date.now(), { style: "compact" })}
                </GitWhen>
              </Fact>
              <Fact label="Branches">{about.branchCount}</Fact>
              <Fact label="Tags">{about.tagCount}</Fact>
            </Facts>
          </>
        )}
        {storage}
      </div>
    </Card>
  );
}

/** What the picker's button says the pages read. */
const readingLabel = (home: GitBrowseState<GitHome>, rev: string | undefined) => {
  if (home.state !== "known") return rev ?? "main";
  return home.answer.ref.kind === "commit" && home.answer.sha !== null
    ? `Commit ${home.answer.sha.slice(0, 7)}`
    : home.answer.ref.name;
};

function ClonePopover({
  appId,
  repo,
  project,
  sha,
}: {
  readonly appId: string;
  readonly repo: string;
  readonly project: string;
  /** The commit the pages read; none before it is known or where there is none. */
  readonly sha: string | null;
}) {
  const archive = useGitArchive(appId, repo, sha);
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="secondary" size="sm" />}>Clone</PopoverTrigger>
      <PopoverPopup align="end" width="lg">
        <div className="flex flex-col gap-4">
          <section aria-label="Clone with HTTPS" className="flex flex-col gap-2">
            <Text render={<h2 />} variant="heading">
              Clone with HTTPS
            </Text>
            <ZeropsGitCredentials appId={appId} repo={repo} />
          </section>
          {repo === RECIPE_REPO ? null : (
            <GitTokenGuide key={`${appId}:${repo}`} project={project} />
          )}
          {sha === null ? null : <GitArchiveButton archive={archive} />}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/**
 * A repository page's one line: its way back, its name and Clone. Under a project the way back is
 * the project (`back`); on our Git's own page, Code's trail above it.
 */
export function GitRepoHeading({
  appId,
  project,
  repo,
  actions,
  back,
}: {
  readonly appId: string;
  readonly project: string;
  readonly repo: string;
  readonly actions?: ReactNode;
  /** The page above it, as a link element, where the page stands under a project. */
  readonly back?: ReactElement | undefined;
}) {
  const name = repo === RECIPE_REPO ? SETUP_FILES : repo;
  return (
    <PageHeader
      actions={actions}
      back={back}
      // Under the settings bar the bar explains it (`SettingsHelp`).
      help={back === undefined ? undefined : <CodeHelp />}
      title={name}
      trail={
        back === undefined ? (
          <InPhoneBar>
            <WorkspaceBreadcrumb ariaLabel="Repository">
              <WorkspaceBreadcrumbItem>
                <GitBrowserLink to={{}} tone="muted">
                  Code
                </GitBrowserLink>
              </WorkspaceBreadcrumbItem>
              <WorkspaceBreadcrumbSeparator />
              <WorkspaceBreadcrumbItem className="min-w-0 shrink">
                <GitBrowserLink to={{ appId }} tone="muted">
                  {project}
                </GitBrowserLink>
              </WorkspaceBreadcrumbItem>
              <WorkspaceBreadcrumbSeparator />
              <WorkspaceBreadcrumbItem className="min-w-0 shrink" current>
                <span className="min-w-0 truncate">{name}</span>
              </WorkspaceBreadcrumbItem>
            </WorkspaceBreadcrumb>
          </InPhoneBar>
        ) : undefined
      }
    />
  );
}

/**
 * Where the repository's code also is, as a link that leaves Mate, at the end of its first line;
 * its room held while that is read.
 */
function WhereLink({
  where,
  reading,
  href,
}: {
  readonly where: string | undefined;
  readonly reading: boolean;
  readonly href: string | undefined;
}) {
  if (where === undefined)
    return reading ? <Skeleton aria-hidden="true" className="h-5 w-32" shape="pill" /> : null;
  return href === undefined ? (
    <Text className="min-w-0 truncate" render={<span />} variant="description">
      {where}
    </Text>
  ) : (
    <Button
      className="min-w-0"
      render={<a href={href} rel="noreferrer" target="_blank" />}
      size="sm"
      variant="ghost"
    >
      <span className="min-w-0 truncate">{where}</span>
      <ArrowUpRightIcon aria-hidden="true" />
    </Button>
  );
}

/**
 * What the repository's state asks of the person, as a row: its words, how many changes wait for
 * it where its link stopped, and its fix.
 */
export function RepoStandingRow({
  standing,
  openChanges,
}: {
  readonly standing: RepoStanding;
  readonly openChanges: number | undefined;
}) {
  const waiting =
    standing.holds && openChanges !== undefined && openChanges > 0
      ? `${String(openChanges)} ${oneOrMany(openChanges, "change waits", "changes wait")} for it`
      : null;
  return (
    <PageRow
      fix={standing.fix}
      lead={
        <LogoTile>
          <GitHubIcon />
        </LogoTile>
      }
      line={
        standing.line === null && standing.note === null ? undefined : (
          <>
            {standing.line === null ? null : `${standing.line.replace(/\.$/u, "")}. `}
            {waiting === null ? null : `${waiting}. `}
            {standing.note}
          </>
        )
      }
      title={standing.words}
    />
  );
}

const TAB_ICONS: Readonly<Record<string, typeof Code2Icon>> = {
  Code: Code2Icon,
  Changes: GitPullRequestIcon,
  History: HistoryIcon,
  Compare: GitCompareArrowsIcon,
  Search: SearchIcon,
};

/** Folded tabs keep a visible mark while their labels remain available to assistive technology. */
function GitRepoTabIcon({ label }: { readonly label: string }) {
  const folded = useTabFolded();
  const Icon = TAB_ICONS[label];
  return folded && Icon !== undefined ? <Icon aria-hidden="true" size={16} /> : null;
}

/** The tabs and their picker, using the held open-change count. */
export function GitRepoTabs({
  view,
  openChanges,
  picker,
  onTab,
  end,
}: {
  readonly view: GitView;
  readonly openChanges: number | undefined;
  readonly picker: ReactNode;
  readonly onTab: (view: GitView) => void;
  /** At the line's end: where its code also is, and the repository's menu. */
  readonly end?: ReactNode;
}) {
  const active = GIT_VIEW_TABS.find((tab) => tab.views.includes(view)) ?? GIT_VIEW_TABS[0]!;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {picker}
      <div className="min-w-0 flex-1">
        <TabStrip
          activeId={active.label}
          items={GIT_VIEW_TABS.map((tab) => ({ id: tab.label, label: tab.label }))}
          onSelect={(id) => {
            const tab = GIT_VIEW_TABS.find((candidate) => candidate.label === id) ?? active;
            onTab(tab.views[0]!);
          }}
        >
          {GIT_VIEW_TABS.map((tab) => (
            <Tab active={tab === active} key={tab.label} tabId={tab.label}>
              <TabPress title={tab.label} onClick={() => onTab(tab.views[0]!)}>
                <GitRepoTabIcon label={tab.label} />
                <TabLabel>{tab.label}</TabLabel>
                {tab.label === "Changes" && openChanges !== undefined && openChanges > 0 ? (
                  <TabCount>{openChanges}</TabCount>
                ) : null}
              </TabPress>
            </Tab>
          ))}
        </TabStrip>
      </div>
      {end === undefined ? null : <div className="flex min-w-0 items-center gap-1">{end}</div>}
    </div>
  );
}

/** The Code page and its About share the same responsive layout in the flow and the page. */
export function GitRepoColumns({
  children,
  about,
}: {
  readonly children: ReactNode;
  readonly about: ReactNode;
}) {
  return (
    // Under the page on a phone, About comes once the page above it is read (`data-git-reading`):
    // drawn under its stand-in, the files pushed it down the screen.
    <div className="group/columns grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0">{children}</div>
      <div className="min-w-0 self-start max-lg:group-has-[[data-git-reading]]/columns:hidden">
        {about}
      </div>
    </div>
  );
}

export function GitRepoFrame({
  appId,
  repo,
  project,
  rev,
  view,
  home,
  onHomeAgain,
  changes,
  openChanges,
  banner,
  where,
  whereReading = false,
  whereHref,
  children,
  onPick,
  onTab,
  back,
}: {
  readonly appId: string;
  readonly repo: string;
  readonly project: string;
  /** The page above it, where the page stands under a project. */
  readonly back?: ReactElement | undefined;
  readonly rev: string | undefined;
  readonly view: GitView;
  readonly home: GitBrowseState<GitHome>;
  readonly onHomeAgain: () => void;
  readonly changes: ReadonlyArray<PickerChange>;
  readonly openChanges: number | undefined;
  readonly banner?: ReactNode;
  readonly where?: string | undefined;
  readonly whereReading?: boolean | undefined;
  readonly whereHref?: string | undefined;
  readonly children: ReactNode;
  readonly onPick: (rev: string) => void;
  readonly onTab: (view: GitView) => void;
}) {
  const about = home.state === "known" ? home.answer.about : null;
  return (
    <RepositoryUpkeep
      key={`${appId}:${repo}`}
      appId={appId}
      project={project}
      repo={repo}
      homeStorage={about?.storage}
    >
      {({ menu, standing, storage, limit }) => {
        const row =
          standing === null ? null : (
            <RepoStandingRow openChanges={openChanges} standing={standing} />
          );
        return (
          <div className="flex min-w-0 flex-col gap-8">
            <GitRepoHeading
              appId={appId}
              back={back}
              project={project}
              repo={repo}
              actions={
                <ClonePopover
                  appId={appId}
                  repo={repo}
                  project={project}
                  sha={home.state === "known" ? home.answer.sha : null}
                />
              }
            />
            <div className="flex min-w-0 flex-col gap-4">
              {banner}
              <GitRepoTabs
                view={view}
                openChanges={openChanges}
                onTab={onTab}
                end={
                  <>
                    <WhereLink href={whereHref} reading={whereReading} where={where} />
                    {menu}
                  </>
                }
                picker={
                  <GitRefPicker
                    appId={appId}
                    repo={repo}
                    label={readingLabel(home, rev)}
                    kind={home.state === "known" ? home.answer.ref.kind : null}
                    changes={changes}
                    mounted={about?.remote != null}
                    onPick={onPick}
                  />
                }
              />
              {home.state === "known" ? (
                <GitHomeAgain home={home} onHomeAgain={onHomeAgain} />
              ) : null}
              {/* On Changes it heads the changes it holds up; elsewhere it stands alone. */}
              {row === null || view === "changes" ? null : <PageRows>{row}</PageRows>}
              <RepoStandingContext
                value={
                  view === "changes" && standing !== null ? { row, holds: standing.holds } : null
                }
              >
                {view === "home" ? (
                  <GitRepoColumns
                    about={
                      <GitRepoFacts
                        about={about}
                        reading={home.state === "unread"}
                        storage={
                          <GitStorageFigure limit={limit} storage={about?.storage} view={storage} />
                        }
                      />
                    }
                  >
                    {children}
                  </GitRepoColumns>
                ) : (
                  children
                )}
              </RepoStandingContext>
            </div>
          </div>
        );
      }}
    </RepositoryUpkeep>
  );
}
