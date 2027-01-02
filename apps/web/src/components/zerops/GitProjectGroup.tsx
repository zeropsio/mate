/**
 * Code's project and repository rows: a project is a group headed by its Mate's face with its
 * setup files at its end, its repositories the rows on its card. The overview and a project's own
 * page both draw their repositories with these rows.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import { RECIPE_REPO, SETUP_FILES } from "@t3tools/shared/recipeRepo";
import { ChevronRightIcon, FolderGit2Icon } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import {
  codeStandingLine,
  codeStandingSentence,
  gitOverviewGroups,
  gitStandingNotice,
  type GitOverviewRepository,
} from "@t3tools/client-runtime/zerops";
import type { KeptGitQuestionView } from "@t3tools/client-runtime/data";
import { formatStorageBytes } from "@t3tools/client-runtime/zerops/gitBrowse/home";
import { repoAnswer, repoRelationship } from "@t3tools/client-runtime/zerops/repoState";
import type { KnownMateFace } from "~/zerops/mateFaces";
import { appBasePath } from "~/basePath";
import { agoWords } from "@t3tools/shared/timeWords";
import type { CodeStandingView } from "~/zerops/useCodeStandings";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useNearViewport } from "~/hooks/useNearViewport";
import { useGitChangesStatus } from "~/zerops/useMarkedLine";
import { GitHubIcon } from "../Icons";
import { SettingsGroup } from "../settings/settingsLayout";
import { Badge } from "../ui/badge";
import { Button, InlineButton } from "../ui/button";
import { Dot } from "../ui/dot";
import { EmptyState } from "../ui/empty";
import { Failure } from "../ui/failure";
import { LogoTile } from "../ui/logo-tile";
import { StatusMark } from "../ui/status-mark";
import { Row } from "../ui/row";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { CodeStandingActions } from "./CodeStandingActions";
import { KeptCodeQuestion } from "./KeptCodeQuestion";
import { repositoryWhere } from "./ZeropsGitPage.logic";
import { MateFace } from "./primitives";
import { STATUS_BADGE_TONE } from "./primitives/statusBadgeTone";

export type GitGroup = ReturnType<typeof gitOverviewGroups>["groups"][number];
export type GitLinks = {
  readonly repositoryHref?: ((appId: string, repo: string, view?: "changes") => string) | undefined;
  readonly onOpenRepository?: ((appId: string, repo: string, view?: "changes") => void) | undefined;
};

/** The Mate a project's code belongs to: the face its group is headed by. */
interface GitProjectMate {
  readonly identity?: KnownMateFace | undefined;
  readonly chief: boolean;
}

type GroupProps = GitLinks & {
  readonly group: GitGroup;
  readonly view: CodeStandingView;
  readonly question?: KeptGitQuestionView | undefined;
  readonly answer?: ((choice: "keep" | "delete") => Promise<void>) | undefined;
  readonly onAddMate?: (() => void) | undefined;
  readonly onDelete?: (() => void) | undefined;
  readonly onReview?: (() => void) | undefined;
  readonly onOpenProject?: (() => void) | undefined;
  readonly mate?: GitProjectMate | undefined;
};

function intercept(event: MouseEvent, action: (() => void) | undefined) {
  if (
    action === undefined ||
    event.button !== 0 ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.shiftKey
  )
    return;
  event.preventDefault();
  action();
}

export function GitStandingBadge({ standing }: { readonly standing: GitGroup["standing"] }) {
  const notice = gitStandingNotice(standing);
  return notice === undefined ? null : (
    <Badge tone={STATUS_BADGE_TONE[notice.tone]}>{notice.words}</Badge>
  );
}

export function gitGroupFacts(group: GitGroup): string {
  const count =
    group.repositoryCount === 0
      ? "No code repository"
      : oneOrMany(
          group.repositoryCount,
          "1 repository",
          `${String(group.repositoryCount)} repositories`,
        );
  return count + (group.size.complete ? ` · ${formatStorageBytes(group.size.bytes)}` : "");
}

/** The project's setup repository, as the press at its heading's end. */
export function GitSetup({
  group,
  repositoryHref,
  onOpenRepository,
}: GitLinks & { readonly group: GitGroup }) {
  if (group.setup === undefined) return null;
  const open = group.setup.changes.length;
  const href = repositoryHref?.(group.appId, RECIPE_REPO);
  return (
    <Button
      variant="ghost-muted"
      size="sm"
      render={<a href={href} />}
      onClick={(event) =>
        intercept(
          event,
          onOpenRepository === undefined
            ? undefined
            : () => onOpenRepository(group.appId, RECIPE_REPO),
        )
      }
    >
      {SETUP_FILES}
      {open === 0 ? "" : ` · ${String(open)} open`}
      <ChevronRightIcon />
    </Button>
  );
}

/** A project's face: its Mate's, a still one while it has none. */
function ProjectFace({
  mate,
  standing,
}: {
  readonly mate: GitProjectMate | undefined;
  readonly standing: GitGroup["standing"];
}) {
  if (mate?.identity !== undefined)
    return (
      <MateFace size={20} state="idle" tint={mate.identity.tint} shape={mate.identity.shape} />
    );
  // Nobody works on kept code: its face sleeps.
  const working = standing.kind === "in-use" || standing.kind === "unread";
  return <MateFace size={20} state={working ? "idle" : "sleep"} tint="slate" />;
}

/** A project's repositories, one row each on the card they stand on. */
export function GitRepositoryRows({
  appId,
  repositories,
  repositoryHref,
  onOpenRepository,
}: GitLinks & {
  readonly appId: string;
  readonly repositories: ReadonlyArray<GitOverviewRepository>;
}) {
  return repositories.map((repository) => (
    <GitRepositoryRow
      key={repository.name}
      appId={appId}
      repository={repository}
      repositoryHref={repositoryHref}
      onOpenRepository={onOpenRepository}
    />
  ));
}

/**
 * A repository's row. Where its open changes stand is a read of its application's detail and Work,
 * so the row asks for it once it is near the view.
 */
function GitRepositoryRow({
  appId,
  repository,
  repositoryHref,
  onOpenRepository,
}: GitLinks & { readonly appId: string; readonly repository: GitGroup["repositories"][number] }) {
  const { ref, near } = useNearViewport<HTMLDivElement>();
  const href = repositoryHref?.(appId, repository.name);
  const changesHref = repositoryHref?.(appId, repository.name, "changes");
  const status = useGitChangesStatus(near ? appId : undefined, repository.changes);
  const { github } = repoRelationship(repository.facts);
  const answer =
    repository.facts &&
    repoAnswer({ ...repository.facts, name: repository.name }, { now: Date.now() });
  const line = [
    answer?.connection?.withDestination ?? repositoryWhere(repository.facts),
    repository.facts?.usedBytes === undefined
      ? undefined
      : formatStorageBytes(repository.facts.usedBytes),
  ].filter((part) => part !== undefined);
  const openRow = () => {
    if (onOpenRepository !== undefined) onOpenRepository(appId, repository.name);
    else if (href !== undefined) window.location.assign(href);
  };
  return (
    <div className="px-2.5 py-1" ref={ref}>
      <Row
        control={
          <>
            {repository.coverage === "unread" ? (
              <Text variant="meta">Changes not read yet</Text>
            ) : status === undefined ? null : (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <InlineButton
                      tone="plain"
                      render={<a href={changesHref} />}
                      onClick={(event) =>
                        intercept(
                          event,
                          onOpenRepository === undefined
                            ? undefined
                            : () => onOpenRepository(appId, repository.name, "changes"),
                        )
                      }
                    />
                  }
                >
                  {status.tone === "failed" || status.tone === "attention" ? (
                    <Dot tone={STATUS_BADGE_TONE[status.tone]} />
                  ) : null}
                  <Badge tone="info">{status.open} open</Badge>
                </TooltipTrigger>
                <TooltipPopup side="top">{status.words}</TooltipPopup>
              </Tooltip>
            )}
            <span className="w-12 text-end">
              <Text variant="meta">
                {repository.facts === undefined
                  ? undefined
                  : agoWords(repository.facts.updatedAt, Date.now(), { style: "compact" })}
              </Text>
            </span>
            <ChevronRightIcon aria-hidden className="size-4 text-muted-foreground" />
          </>
        }
        controlStays
        data-zerops-git-app={appId}
        data-zerops-git-repository={repository.name}
        lead={<LogoTile>{github !== null ? <GitHubIcon /> : <FolderGit2Icon />}</LogoTile>}
        line={
          answer?.connection ? (
            <StatusMark state={{ ...answer.connection, word: line.join(" · ") }} />
          ) : line.length === 0 ? undefined : (
            line.join(" · ")
          )
        }
        lineWraps={answer !== undefined}
        onClick={(event) => {
          if (!(event.target as Element).closest("a,button")) openRow();
        }}
        onKeyDown={(event) => {
          if (event.target === event.currentTarget && event.key === "Enter") openRow();
        }}
        pressable
        role="link"
        tabIndex={0}
        title={
          <InlineButton
            tone="plain"
            render={<a href={href} />}
            onClick={(event) =>
              intercept(
                event,
                onOpenRepository === undefined
                  ? undefined
                  : () => onOpenRepository(appId, repository.name),
              )
            }
          >
            <Text className="block" truncate variant="code">
              {repository.name}
            </Text>
          </InlineButton>
        }
      />
    </div>
  );
}

/** One project's code: its heading with the face of its Mate, and its repositories on one card. */
export function GitProjectGroup(props: GroupProps) {
  const { group, view, answer, mate } = props;
  const { standing } = group;
  // Its deletion under way took the question with it.
  const question = standing.kind === "deleting" ? undefined : props.question;
  // The question says itself what the project lacks.
  const sentence =
    question !== undefined
      ? undefined
      : (codeStandingSentence(group.name, standing) ??
        (standing.kind === "unread" ? codeStandingLine(standing)?.words : undefined));
  const line = [mate?.chief ? "The Chief Mate's own code." : undefined, sentence]
    .filter((part) => part !== undefined)
    .join(" ");
  // On a phone the heading keeps the line to itself: its presses stand on the card.
  const pressesOnCard = useMediaQuery("max-sm");
  const projectHref = `${appBasePath()}/git?${new URLSearchParams({ appId: group.appId })}`;
  const used = question === undefined && (standing.kind === "in-use" || standing.kind === "unread");
  const { addMate, delete: deletes, review } = view.offers;
  const offered =
    used || (addMate === "none" && deletes === "none" && !review) ? undefined : (
      <CodeStandingActions
        name={group.name}
        view={view}
        onAddMate={props.onAddMate}
        onDelete={props.onDelete}
        onReview={props.onReview}
      />
    );
  const draw = (questionPresses?: ReactNode, lines?: ReactNode) => {
    const presses = question === undefined ? offered : questionPresses;
    const onCard = pressesOnCard ? presses : undefined;
    return (
      <SettingsGroup
        action={
          used ? (
            <GitSetup
              group={group}
              repositoryHref={props.repositoryHref}
              onOpenRepository={props.onOpenRepository}
            />
          ) : pressesOnCard ? undefined : (
            presses
          )
        }
        line={line === "" ? undefined : line}
        mark={<ProjectFace mate={mate} standing={standing} />}
        title={
          <span className="flex min-w-0 items-center gap-2" data-git-project={group.appId}>
            <InlineButton
              tone="plain"
              render={<a href={projectHref} />}
              onClick={(event) => intercept(event, props.onOpenProject)}
            >
              {group.name}
            </InlineButton>
            <GitStandingBadge standing={standing} />
          </span>
        }
      >
        {!lines && !onCard && view.stopped === undefined ? null : (
          <div className="flex flex-col gap-2 px-5 py-4">
            {lines}
            {onCard}
            {view.stopped === undefined ? null : <Failure size="line" cause={view.stopped} />}
          </div>
        )}
        {group.repositories.length > 0 ? (
          <GitRepositoryRows appId={group.appId} repositories={group.repositories} {...props} />
        ) : lines === undefined && group.listed ? (
          <EmptyState size="list">No code yet</EmptyState>
        ) : null}
      </SettingsGroup>
    );
  };
  return question === undefined ? (
    draw()
  ) : (
    <KeptCodeQuestion view={question} answer={answer} deletion={view.deletion}>
      {({ presses, lines }) => draw(presses, lines)}
    </KeptCodeQuestion>
  );
}
