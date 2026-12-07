import { HqEnvironmentId } from "@t3tools/contracts";
import {
  NOT_READ_INVENTORY,
  type HqNavigationRead,
  type AppEnvironmentsRead,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { RuntimeStopPublicAccess } from "./StopPublicAccess";
/**
 * A project group's page, and one stop's, in place of the thread.
 *
 * The left menu draws a project as a timeline of where work *is*. These are
 * the same drawing with room: the group's over *time*, a stop's around the one
 * commit it happens to be running. They mount under the chat layout and stand
 * in the frame /zerops stands in, so the menu stays put and only the pane changes —
 * "I imagine the group and the prod/stage detail to be in place of the chat"
 * (the owner, 2026-09-19).
 *
 * The flow is the application's, read while the page is drawn (`projectFlows`),
 * and history summaries use recorded domain rows. Commit comparisons are requested only after
 * the person expands a release (`useReleaseComparisons`).
 *
 * Structural only — what a row says is `projectFlow.ts`'s and
 * `groupHistory.ts`'s (rule R5).
 */
import { StopReadAgain } from "./StopReadAgain";
import { ProjectPagePill } from "./ProjectPagePill";
import {
  buildCanonicalGroupTree,
  heldGroupLabel,
  projectNameInApp,
  readZeropsMembership,
  type CanonicalEnvironmentRow as EnvironmentRow,
  type GroupRowTone,
  type CanonicalGroup,
  type ZeropsProject,
  firstDeployLine,
  firstDeployTone,
  stageFirstDeploy,
  type FirstDeploy,
} from "@t3tools/client-runtime/zerops";
import { stopView, type Deployment } from "@t3tools/client-runtime/zerops/flow";
import type { Shown } from "@t3tools/client-runtime/zerops/knowledge";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";
import { useNavigate } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { useCallback, useId, useMemo } from "react";

import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import {
  useAppsEnvironments,
  useProjectFlows,
  useStopDeploymentsShown,
  type ZeropsProjectFlow,
} from "~/zerops/projectFlows";
import { useHqAppFailure } from "~/zerops/useHqAppDetail";
import { ZeropsReadFailure } from "./ZeropsReadFailure";
import { ZeropsHostedFrame } from "./landing/ZeropsHostedFrame";
import { PageHeader } from "../ui/page-header";
import { Crumbs, PageTrail, usePageTrail, type Crumb } from "./system";
import { STATUS_BADGE_TONE, VerdictPanelWaiting } from "./primitives";
import { ZeropsChangeReview } from "./review/ZeropsChangeReview";
import {
  useHeldInventory,
  useInventoryRead,
  withheldProjectNotice,
} from "~/zerops/inventoryContext";
import { unreadFlowWords, type UnreadFlowWords } from "~/zerops/hqRead.logic";
import { Button, InlineButton } from "../ui/button";
import { Loading } from "../ui/loading";
import { Badge } from "~/components/ui/badge";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import { stopRowSays } from "./place/place.logic";
import { Text } from "~/components/ui/text";
import { Section } from "~/components/ui/section";

/** A stop's tone as a dot's. Neutral wears none: nothing has been deployed. */
const STOP_DOT_TONE: Record<GroupRowTone, ServiceStatusToneId | undefined> = {
  good: "ok",
  pending: "busy",
  bad: "failed",
  neutral: undefined,
};

/**
 * The group behind a route parameter, from the same derivation the menu names
 * it by (`buildCanonicalGroupTree`).
 *
 * A page titled by its route parameter shows a raw id; a page that wants to
 * *rename* the project needs the group itself, the HQ application its name is
 * kept on.
 */
function useGroup(groupId: string): CanonicalGroup | undefined {
  const { listing } = useZeropsCandidates();
  return useMemo(
    // Order is irrelevant here — a lookup by groupId, not a listing.
    () =>
      buildCanonicalGroupTree(heldCandidates(listing).rows, { order: "name" }).groups.find(
        (entry) => entry.group.groupId === groupId,
      )?.group,
    [groupId, listing],
  );
}

/**
 * What a stop says in place of its content while the grant withholds its
 * project (DESIGN §3.4), and the stops whose content may be read — what the
 * attention panel is drawn from.
 */
export function useWithheldStops(environments: ReadonlyArray<EnvironmentRow> | undefined): {
  readonly withheldNotice: (projectId: string) => string | null;
  readonly shown: ReadonlyArray<EnvironmentRow>;
} {
  const inventory = useInventoryRead() ?? NOT_READ_INVENTORY;
  const withheldNotice = useCallback(
    // A row of the project's page: a removal is its own route's to say (a rename proves one).
    (projectId: string) =>
      withheldProjectNotice(inventory, projectId, undefined, { removal: false }),
    [inventory],
  );
  const shown = useMemo(
    () =>
      environments === undefined
        ? EMPTY_STOPS
        : environments.filter(
            (environment) =>
              environment.target.kind !== "zerops" ||
              withheldNotice(environment.target.projectId) === null,
          ),
    [environments, withheldNotice],
  );
  return { withheldNotice, shown };
}

/**
 * The project's name: the listing's, else — the listing failed, lapsed, or withholds every member —
 * the name HQ places its members under; undefined only while neither knows it.
 */
export function useGroupName(groupId: string): string | undefined {
  const held = useHeldInventory();
  const listed = useGroup(groupId)?.name;
  return listed ?? (held === null ? undefined : heldGroupLabel(held.projects, groupId));
}

/**
 * Where each declared stage of the group that runs nothing stands on its first deploy
 * (`stageFirstDeploy`), as its cell on the projects page and the menu say it: from what the
 * platform runs, HQ's jobs of its deploys, and whether HQ is still bringing it up.
 */
export function useStageFirstDeploys(
  flow: ZeropsProjectFlow | undefined,
): (projectId: string) => FirstDeploy | undefined {
  const { listing } = useZeropsCandidates();
  const deployments = useStopDeploymentsShown();
  return (projectId) => {
    const row = flow?.environments.find(
      (entry) =>
        entry.target.kind === "zerops" &&
        entry.target.projectId === projectId &&
        entry.tier === "stage",
    );
    const candidate = heldCandidates(listing).rows.find((entry) => entry.project.id === projectId);
    return stageFirstDeploy({
      birth: row?.birth,
      projectStatus: candidate?.project.status,
      services: candidate?.services === undefined ? undefined : candidate.services.statuses,
      deployment: deployments.get(projectId),
      deploys: row?.deploys,
      keyGap: row?.keyGap ?? false,
    });
  };
}

type RuntimeStopIdentity = {
  readonly projectId: string;
  readonly environmentId?: HqEnvironmentId;
  readonly name: string;
  readonly tier: "production" | "stage";
};
export function runtimeStopsOf(
  groupId: string,
  projects: ReadonlyArray<ZeropsProject>,
  declared:
    | ReadonlyArray<
        Pick<
          import("@t3tools/client-runtime/zerops/hq").CanonicalHqEnvironment,
          "id" | "target" | "name" | "tier"
        >
      >
    | undefined,
): ReadonlyArray<RuntimeStopIdentity> {
  const stops = new Map<string, RuntimeStopIdentity>();
  for (const project of projects) {
    const membership = readZeropsMembership(project);
    if (membership.groupId !== groupId) continue;
    if (membership.role !== "prod" && membership.role !== "stage" && membership.role !== "devstage")
      continue;
    stops.set(project.id, {
      projectId: project.id,
      name: projectNameInApp(project),
      tier: membership.role === "prod" ? "production" : "stage",
    });
  }
  if (declared !== undefined)
    for (const stop of declared) {
      if (stop.target.kind !== "zerops") continue;
      stops.set(stop.target.projectId, {
        projectId: stop.target.projectId,
        environmentId: stop.id,
        name: stop.name,
        tier: stop.tier,
      });
    }
  return [...stops.values()];
}

/**
 * The Mates of a group that are also its stage (`devstage`): HQ deploys nothing to them, their
 * agent does, and they stand for the stage in the *Environments* section.
 */
export function useRuntimeStops(groupId: string): ReadonlyArray<RuntimeStopIdentity> {
  const projects = useHeldInventory()?.projects ?? NOT_READ_INVENTORY.projects;
  const declared = useAppsEnvironments(useMemo(() => [groupId], [groupId]))[groupId]?.environments;
  return runtimeStopsOf(groupId, projects, declared);
}

/** Runtime remains readable when HQ's changes/release detail has not answered. */
export function ZeropsRuntimeStops({
  stops,
  deployments,
  onOpen,
}: {
  readonly stops: ReadonlyArray<{
    readonly projectId: string;
    readonly environmentId?: HqEnvironmentId;
    readonly name: string;
    readonly tier: "production" | "stage";
  }>;
  readonly deployments: ReadonlyMap<string, Shown<Deployment>> | undefined;
  readonly onOpen?: (projectId: string) => void;
}) {
  if (stops.length === 0) return null;
  return (
    <Section title="Environments">
      <ul className="flex flex-col gap-3">
        {stops.map((stop) => {
          const view = stopView({
            deployment: deployments?.get(stop.projectId) ?? UNREAD_DEPLOYMENT,
            row: undefined,
            nowMs: 0,
          });
          const says = stopRowSays(stop.tier, view);
          const words = (
            <>
              <span className="text-body font-medium">
                {environmentTitle(stop.tier, stop.name)}
              </span>
              {says.version === undefined ? null : (
                <span className="font-mono text-caption text-muted-foreground tabular-nums">
                  {says.version}
                </span>
              )}
              <Badge
                dot
                tone={
                  STATUS_BADGE_TONE[
                    says.tone === undefined ? "off" : (STOP_DOT_TONE[says.tone] ?? "off")
                  ]
                }
              >
                {says.word}
              </Badge>
            </>
          );
          return (
            <li className="flex min-w-0 flex-col gap-2" key={stop.projectId}>
              <div className="flex min-w-0 items-center gap-3">
                {onOpen === undefined ? (
                  <span className="flex min-w-0 items-center gap-3">{words}</span>
                ) : (
                  <Button
                    className="-ms-3 min-w-0"
                    onClick={() => onOpen(stop.environmentId ?? stop.projectId)}
                    variant="ghost"
                  >
                    <span className="flex min-w-0 items-center gap-3">{words}</span>
                  </Button>
                )}
                <StopReadAgain projectId={stop.projectId} />
              </div>
              <RuntimeStopPublicAccess projectId={stop.projectId} />
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
export const NO_ROUTE_ENVIRONMENTS = Atom.make<AppEnvironmentsRead>({
  environments: undefined,
  unread: [],
});
export const NO_ROUTE_NAVIGATION = Atom.make<HqNavigationRead>({
  structure: null,
  organization: null,
  people: {},
  read: "unread",
  refusal: null,
  capped: false,
  slow: false,
  updateRequired: false,
  coreBuild: undefined,
  link: { kind: "unreachable", since: null },
  retrying: false,
});

/**
 * A change's own page: its review, at its own address (pass 17).
 *
 * The page and the dialog that opens over the conversation are one surface in two frames — the
 * same sections, in the same words, in a column the conversation's width. The page is the review:
 * nothing opens over it, and its one button is pinned in view.
 *
 * `#4` used to be a link into Gitea, which was a sign-in page for everybody. Everything a change is
 * — its description, files, conversation and commits — is read here from HQ, as the person.
 */
export function ZeropsChangeDetailPage({
  groupId,
  repository,
  number,
  pill,
}: {
  readonly groupId: string;
  readonly repository: string;
  readonly number: number;
  /**
   * The project's pill over the page, given by its route (`ZeropsChangeRoutePage`). In a conversation's
   * panel the page stands under the conversation's own pill and takes none: one pill per surface.
   */
  readonly pill?: React.ReactNode;
}) {
  // A pill names the project, the page's own or the conversation's: the trail holds no step of it.
  const trail = usePageTrail({ here: `#${String(number)}` });
  const titleId = useId();
  return (
    // The trail heads the review's title, as a project's page heads its own: no bar of its own
    // over it, which in the panel stood a second strip under the panel's tabs.
    <ZeropsHostedFrame {...(pill === undefined ? { bar: false } : { pill })} width="column">
      <ZeropsChangeReview
        frame="page"
        trail={<Crumbs trail={trail} />}
        onClose={STAYS}
        target={{ kind: "change", groupId, repository, number }}
        titleId={titleId}
      />
    </ZeropsHostedFrame>
  );
}

/** A change's page at its own route: the review under the project's pill. */
export function ZeropsChangeRoutePage(props: {
  readonly groupId: string;
  readonly repository: string;
  readonly number: number;
}) {
  const groupName = useGroupName(props.groupId);
  return (
    <ZeropsChangeDetailPage
      {...props}
      pill={<ProjectPagePill groupId={props.groupId} page="change" projectName={groupName} />}
    />
  );
}

/** The page has nothing to close: what would close a dialog leaves it where it is. */
const STAYS = () => {};

/** Nobody to name, before the flow is read. */
const EMPTY_STOPS: ReadonlyArray<EnvironmentRow> = [];

/** A stop whose project the flow has no listing for: not read, never "nothing". */
export const UNREAD_DEPLOYMENT: Shown<Deployment> = { state: "unread", waitingFor: null };

/** A section with nothing in it yet, and the way to put something there. */
/** A stop's version column shares its page's runtime answer, including a failure or wait. */
export function StopLine(props: {
  readonly environment: EnvironmentRow;
  readonly groupId: string;
  readonly notice: string | null;
  readonly firstDeploy?: FirstDeploy | undefined;
}) {
  if (props.environment.target.kind === "git")
    return <GitStopLine environment={props.environment} groupId={props.groupId} />;
  return <ZeropsStopLine {...props} />;
}
function GitStopLine({
  environment,
  groupId,
}: {
  readonly environment: EnvironmentRow;
  readonly groupId: string;
}) {
  const navigate = useNavigate();
  return (
    <span className="py-2 text-body">
      <InlineButton
        data-zerops-environment-id={environment.id}
        onClick={() => {
          void navigate({
            to: "/group/$groupId/$projectId",
            params: { groupId, projectId: environment.id },
          });
        }}
        tone="plain"
      >
        {environmentTitle(environment.tier, environment.name)}
      </InlineButton>
    </span>
  );
}
function ZeropsStopLine({
  environment,
  firstDeploy,
  groupId,
  notice,
}: {
  readonly environment: EnvironmentRow;
  readonly groupId: string;
  /**
   * Said in place of the stop while the grant withholds its project: its
   * tier stays, and its name, what it runs and its page do not (DESIGN §3.4).
   */
  readonly notice: string | null;
  /** A stage that runs nothing: where its first deploy stands, said as its cell says it. */
  readonly firstDeploy?: FirstDeploy | undefined;
}) {
  const navigate = useNavigate();
  const projectId = environment.target.kind === "zerops" ? environment.target.projectId : undefined;
  const deployments = useStopDeploymentsShown(
    useMemo(() => (projectId === undefined ? [] : [projectId]), [projectId]),
  );
  // The platform's answer, said in the words its card and Sites say a place in (`stopRowSays`).
  const deployment = projectId === undefined ? undefined : deployments.get(projectId);
  const says = stopRowSays(
    environment.tier,
    stopView({ deployment: deployment ?? UNREAD_DEPLOYMENT, row: environment, nowMs: 0 }),
  );
  // Nothing known to run and a first deploy asked for: the line its cell and its page say.
  const settled = says.tone === "good" || says.tone === "pending" || says.tone === "bad";
  const firstWord = settled ? undefined : firstDeployLine(firstDeploy);
  const word = firstWord ?? says.word;
  const dotTone =
    firstWord === undefined
      ? says.tone === undefined
        ? undefined
        : (STOP_DOT_TONE[says.tone] ?? "off")
      : firstDeployTone(firstDeploy);
  const title = environmentTitle(environment.tier, environment.name);
  const open = useCallback(() => {
    void navigate({
      to: "/group/$groupId/$projectId",
      params: { groupId, projectId: environment.id },
    });
  }, [environment.id, groupId, navigate]);
  if (notice !== null) {
    return (
      <li className="flex min-w-0 items-baseline gap-3 px-2 py-2">
        <Text className="shrink-0" variant="heading">
          {environmentTitle(environment.tier, environment.tier)}
        </Text>
        <Text truncate variant="note">
          {notice}
        </Text>
        {projectId === undefined ? null : <StopReadAgain projectId={projectId} />}
      </li>
    );
  }
  return (
    <li>
      <Button
        // Fixed tracks, not a right-ragged flex: a version and a state that
        // start at a different x on every row cannot be read down the column.
        // The state's track holds its longest word whole: the run's column said "Nothing depl…".
        className="w-full min-w-0"
        data-zerops-environment-id={environment.id}
        onClick={open}
        size="lg"
        variant="ghost"
      >
        <span className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_6rem_10.5rem_1rem] items-center gap-3">
          <Text className="min-w-0 text-start" truncate variant="heading">
            {title}
          </Text>
          <span className="truncate text-end font-mono text-caption text-muted-foreground tabular-nums">
            {says.version}
          </span>
          {/* Never a wordless dot on its own: a colour that has to be learnt is
            a colour nobody reads, and a screen reader gets nothing from it. */}
          {/* The dot carries the state; the word supports it. Unsized, it
            inherited 16px and came out larger than the name it annotates. */}
          {dotTone === undefined ? (
            <Text variant="meta">{word}</Text>
          ) : (
            <Text className="shrink-0" variant="note">
              <Badge dot tone={STATUS_BADGE_TONE[dotTone]}>
                {word}
              </Badge>
            </Text>
          )}
          <ChevronRightIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground/60"
          />
        </span>
      </Button>
      {/* An application of several parts: how many, and each that differs from the version. */}
      {environment.parts === undefined ? null : (
        <Text className="block px-2 pb-2" truncate variant="note">
          {environment.parts}
        </Text>
      )}
      {projectId === undefined ? null : <StopReadAgain projectId={projectId} />}
    </li>
  );
}

/**
 * A detail page whose flow is not read yet: `standIn`, in the box of what the page opens with, while
 * the app reads it, and its own words where nothing will (`unreadFlowWords`) — HQ is unavailable,
 * a project not here any more or not the viewer's in Zerops, or reads that failed.
 */
export function UnreadDetail({
  groupId,
  standIn,
}: {
  readonly groupId: string;
  readonly standIn: React.ReactNode;
}) {
  const flows = useProjectFlows(useMemo(() => [groupId], [groupId]));
  const words = unreadFlowWords({
    failure: flows.readFailure,
    groupsRead: flows.groupsRead,
    groupKnown: flows.knownGroups.has(groupId),
  });
  if (words !== null) return <UnreadNote words={words} />;
  return standIn;
}

/** An environment's page opens with its verdict: its panel's box stands in while it is read. */
export function StopVerdictStandIn() {
  return (
    <Loading label="This environment">
      <VerdictPanelWaiting />
    </Loading>
  );
}

/**
 * A place's page: its header (`PageHeader`: the trail above, the title with its state line beside
 * it, the page's verbs at the line's end), then its sections. The trail sits in the page, above the
 * title, so the frame draws no bar of its own.
 */
export function DetailShell({
  pill,
  trail,
  title,
  titleTag,
  summary,
  actions,
  children,
}: {
  /** The project's pill over the page (`ProjectPagePill`). */
  readonly pill?: React.ReactNode;
  /** Where this page sits, outermost first (`usePageTrail`). */
  readonly trail: ReadonlyArray<Crumb>;
  /** Undefined while the name is not read: its line is held, with no placeholder in it. */
  readonly title: string | undefined;
  /** What kind of thing the page is about, as a pill trailing its name. */
  readonly titleTag?: React.ReactNode;
  /** Beside the title: the place's state line. */
  readonly summary?: React.ReactNode;
  /** The verbs this page carries, at the title line's end. */
  readonly actions?: React.ReactNode;
  readonly children: React.ReactNode;
}) {
  return (
    // The project page's width: the trail and the title stay put going between them.
    // With a pill it stands in the bar's place; without one the trail in the page is the top.
    <ZeropsHostedFrame {...(pill === undefined ? { bar: false } : { pill })} width="page">
      {/* The frame's rhythm spaces the header and every block after it, as on the project page. */}
      <PageHeader
        actions={actions}
        summary={summary}
        tag={titleTag}
        title={title}
        trail={<PageTrail trail={trail} />}
      />
      {children}
    </ZeropsHostedFrame>
  );
}

export function Note({ children }: { readonly children: React.ReactNode }) {
  return (
    <Text render={<p />} variant="description">
      {children}
    </Text>
  );
}

/** What a page says in place of a project it cannot read (`unreadFlowWords`). */
export function UnreadNote({ words }: { readonly words: UnreadFlowWords }) {
  if (typeof words === "string") return <Note>{words}</Note>;
  return (
    <div className="flex flex-col gap-0.5">
      <Text render={<p />} variant="heading">
        {words.title}
      </Text>
      <Note>{words.why}</Note>
    </div>
  );
}

export function ProjectReadFailures({
  recipe,
  comparison,
}: {
  readonly recipe: ReturnType<typeof useHqAppFailure>;
  readonly comparison: ZeropsProjectFlow["release"]["comparisonFailure"];
}) {
  return (
    <>
      {recipe === undefined ? null : <ZeropsReadFailure action="Read setup again" {...recipe} />}
      {comparison === undefined ? null : (
        <ZeropsReadFailure action="Compare again" {...comparison} />
      )}
    </>
  );
}
