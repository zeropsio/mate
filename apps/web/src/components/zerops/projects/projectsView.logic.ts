/**
 * The overview's decisions over `groupFlow` — why a project's changes are not known, a stop's
 * line, the containers' one line — the words and the placement, not the pixels. The cards' order
 * is the person's (`projectOrderPreference.ts`), and nothing reorders them.
 */

import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import type { HqOutsideEnvironment } from "@t3tools/shared/hqEnvironment";
import type { UnreadEnvironment } from "@t3tools/client-runtime/zerops/hq";
import { mateParts, type MatePart } from "@t3tools/client-runtime/zerops/mateParts";
import {
  displayChangeTitle,
  deployWord,
  firstDeployLine,
  STAGE_SETTING_UP,
  firstDeployTone,
  hasMate,
  projectNameInApp,
  releaseContentsSummary,
  releaseInFlightReason,
  type CanonicalEnvironmentRow as EnvironmentRow,
  type FlowPullRequest,
  type Moved,
  type GroupEnvironmentTier,
  type GroupFlow,
  type GroupFlowComing,
  type GroupFlowInput,
  type GroupFlowPreview,
  type GroupFlowStop,
  type GroupFlowStopState,
  type GroupNextStepKind,
  type GroupRowTone,
  type PlatformService,
  type ReleaseGate,
  type ZeropsEnvironmentRole,
  type ZeropsEnvironmentServices,
  type ZeropsGroupPendingMember,
  type ZeropsPublicRoute,
} from "@t3tools/client-runtime/zerops";
import {
  CHECKING_WHAT_RUNS,
  NOTHING_DEPLOYED,
  type Deployment,
} from "@t3tools/client-runtime/zerops/flow";
import type { Shown } from "@t3tools/client-runtime/zerops/knowledge";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";

import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import {
  activityOfNow,
  answerAwaitedWords,
  mateFaceFor,
  type ZeropsAgentActivity,
} from "@t3tools/client-runtime/data";
import type { ZeropsRowAction } from "../ZeropsProjectRow.logic";
import {
  COMING_UP_LINE,
  NOT_SET_UP_LINE,
  type ApplicationPlace,
  type MenuTreeState,
  type PublicAddress,
} from "@t3tools/client-runtime/data";

/** The page's URL: `/zerops?group=<groupId>` opens that project's row. */
/**
 * The overview's filter (the owner, 2026-10-12: "we are maybe missing some filters like 'waiting
 * on your' at the top"): the projects where something waits on the viewer, or the viewer's own.
 */
export type OverviewShow = "waiting" | "mine";

export interface ProjectsSearch {
  /** The group whose row opens and scrolls into view. */
  readonly group?: string;
  /** Which projects show; every one without it. */
  readonly show?: OverviewShow;
}

/** `/zerops?group=<groupId>&show=waiting|mine`; anything else is the list as it stands. */
export function parseProjectsSearch(raw: Record<string, unknown>): ProjectsSearch {
  const group = typeof raw.group === "string" && raw.group.length > 0 ? raw.group : undefined;
  const show = raw.show === "waiting" || raw.show === "mine" ? raw.show : undefined;
  return {
    ...(group === undefined ? {} : { group }),
    ...(show === undefined ? {} : { show }),
  };
}

/** Whether a project's card shows under the overview's filter. */
export function overviewKeeps(input: {
  readonly show: OverviewShow | undefined;
  /** Something of it waits on the viewer: a Mate of theirs asks, a change or a release waits. */
  readonly waits: boolean;
  /** A Mate of it is the viewer's, as HQ records it. */
  readonly mine: boolean;
}): boolean {
  if (input.show === "waiting") return input.waits;
  if (input.show === "mine") return input.mine;
  return true;
}

/** What a project's card says needs the person, as the overview orders by it. */
interface OverviewUrgency {
  /** Production is down, or its last release failed. */
  readonly broken: boolean;
  /** A Mate of the viewer's asks: a question, a plan, a run stopped on an error. */
  readonly asks: boolean;
  /** A change waits for the viewer's review, or a release they may make. */
  readonly reviews: boolean;
  /** Something but a Mate's sign-in again waits on the viewer in it (`isSignInAgain`). */
  readonly work: boolean;
}

/**
 * The overview's order: what waits on the person first, the most urgent first — a broken
 * production, then a Mate's question, then reviews and releases — and within each, the order they
 * came in (the menu's own). Under Needs you the projects where work waits lead, in that order, and
 * those where only Mates to sign in again wait follow them. A card moves only when what waits in
 * its project changes, never as its Mates work.
 */
export function overviewOrder<G>(
  groups: ReadonlyArray<G>,
  urgencyOf: (group: G) => OverviewUrgency,
  show: OverviewShow | undefined,
): ReadonlyArray<G> {
  const chores = (urgency: OverviewUrgency) => (show === "waiting" && !urgency.work ? 4 : 0);
  const rank = (urgency: OverviewUrgency) =>
    chores(urgency) + (urgency.broken ? 0 : urgency.asks ? 1 : urgency.reviews ? 2 : 3);
  return groups
    .map((group) => ({ group, urgency: urgencyOf(group) }))
    .toSorted((left, right) => rank(left.urgency) - rank(right.urgency))
    .map(({ group }) => group);
}

/** One of the overview's filters: its words, and how many projects it holds when any. */
interface OverviewFilterTab {
  readonly show: OverviewShow | undefined;
  readonly label: string;
  readonly count: number | undefined;
}

/**
 * The overview's filters as offered: All, then Needs you — counting the things that wait on
 * the viewer, as the menu's badge does (`useViewerWaits`) — and Mine, counting the projects it
 * holds; each says nothing at none (a zero names nothing to look at). A role that never has a
 * Mate of its own (`ownsMates` false: no project, so no Mate, to make) is offered neither while
 * it could not fill them — Needs you comes when something does wait — and the one an address
 * opened stays. With All alone left there is no filter at all.
 */
export function overviewFilterTabs(input: {
  /** How many things wait on the viewer (`useViewerWaits().items`), not how many projects. */
  readonly waiting: number;
  readonly mine: number;
  readonly ownsMates: boolean;
  readonly show: OverviewShow | undefined;
}): ReadonlyArray<OverviewFilterTab> {
  const counted = (count: number) => (count > 0 ? count : undefined);
  const filters: ReadonlyArray<OverviewFilterTab & { readonly fills: boolean }> = [
    {
      show: "waiting",
      label: NEEDS_YOU_WORD,
      count: counted(input.waiting),
      fills: input.ownsMates || input.waiting > 0,
    },
    {
      show: "mine",
      label: "Mine",
      count: counted(input.mine),
      fills: input.ownsMates || input.mine > 0,
    },
  ];
  const offered = filters
    .filter((filter) => filter.fills || filter.show === input.show)
    .map(({ show, label, count }) => ({ show, label, count }));
  return offered.length === 0
    ? []
    : [{ show: undefined, label: "All", count: undefined }, ...offered];
}

/**
 * The steps somebody has something to do for: their rows rise, the left menu
 * dots them. A project without production owes nobody anything —
 * production is not required (the owner, 2026-09-28) — so adding one is the
 * page's offer, never a step that waits.
 */
const AWAITING_STEPS: ReadonlySet<GroupNextStepKind> = new Set([
  "answer-mate",
  "fix-mate",
  "fix-deploy",
  "merge",
  "unblock",
  "release",
]);

/** Whether a next step waits on somebody — never a first task (the Mate is the way in) or none. */
export function nextStepAwaitsSomebody(kind: GroupNextStepKind): boolean {
  return AWAITING_STEPS.has(kind);
}

/**
 * A step's tone, the ladder the attention panel runs down: red broken, amber
 * waiting on a person, blue moving forward, nothing for a first task.
 */
const NEXT_STEP_TONE: Record<GroupNextStepKind, ServiceStatusToneId> = {
  "answer-mate": "attention",
  // Stopped on an error: the failure red, as the approved menu draws it.
  "fix-mate": "failed",
  "fix-deploy": "failed",
  merge: "attention",
  unblock: "attention",
  release: "busy",
  "first-task": "off",
  none: "off",
};

function nextStepTone(kind: GroupNextStepKind): ServiceStatusToneId {
  return NEXT_STEP_TONE[kind];
}

type ContainerState = "ready" | "coming-up" | "not-answering" | "stopped" | "not-in-hq" | "other";

/** A container's state, from the one verb its row offers (`deriveZeropsRowAction`). */
function containerStateOf(kind: ZeropsRowAction["kind"]): ContainerState {
  switch (kind) {
    case "open":
      return "ready";
    case "pending":
      return "coming-up";
    // The overview's one offered Set up is on a Mate HQ holds no record of (`shownUngrouped`).
    case "not-in-hq":
    case "set-up-mate":
      return "not-in-hq";
    case "retry-probe":
      return "not-answering";
    case "start":
      return "stopped";
    case "enable":
    case "remove":
    case "restart":
    case "none":
      return "other";
  }
}

const CONTAINER_STATE_WORD: ReadonlyArray<readonly [ContainerState, string]> = [
  ["ready", "ready"],
  ["coming-up", "coming up"],
  ["not-answering", "not answering"],
  ["stopped", "stopped"],
  ["not-in-hq", "not in this HQ"],
  ["other", "need a look"],
];

const CONTAINERS_NOT_IN_A_PROJECT = "Not in a project";

/**
 * The containers no project holds, as one line: how many are in each state,
 * and how many a re-probe (*Try again*) would ask again — the ones not
 * answering (H9).
 */
export function containersSummary(
  kinds: ReadonlyArray<ZeropsRowAction["kind"]>,
  placementNotice?: string,
): {
  readonly line: string;
  readonly retry: number;
} {
  const counts = new Map<ContainerState, number>();
  for (const kind of kinds) {
    const state = containerStateOf(kind);
    counts.set(state, (counts.get(state) ?? 0) + 1);
  }
  const parts = CONTAINER_STATE_WORD.flatMap(([state, word]) => {
    const count = counts.get(state) ?? 0;
    return count === 0 ? [] : [`${String(count)} ${word}`];
  });
  return {
    line: [placementNotice ?? CONTAINERS_NOT_IN_A_PROJECT, ...parts].join(" · "),
    retry: counts.get("not-answering") ?? 0,
  };
}

/** A row of the page's other containers: a Mate of no project, with the one verb it offers. */
export interface UngroupedRow<T> {
  readonly item: T;
  readonly action: ZeropsRowAction["kind"];
  /** HQ holds no record of it (`mateState`). */
  readonly outsideHq: boolean;
}

/**
 * The page's other containers: HQ's Mates of no project, and a Mate HQ holds no record of where the
 * person may take it in. A foreign environment without a Mate is not among them.
 */
export function shownUngrouped<T extends ZeropsCandidate>(
  rows: ReadonlyArray<UngroupedRow<T>>,
): ReadonlyArray<UngroupedRow<T>> {
  return rows.filter(
    ({ item, action, outsideHq }) => hasMate(item) || (outsideHq && action === "set-up-mate"),
  );
}

/**
 * Why a project's changes are not known: HQ never answered for them and none is held
 * (`ZeropsProjectFlow.changesFailure`), or HQ's rule shows this person the project and not its
 * changes (`read_change`, `useChangeOffers`).
 */
export type ChangesUnknown = "failed" | "unseen";

/**
 * Which of a project's reads are out, so its row's line holds a skeleton rather than a claim.
 * Its changes are HQ's half: "nothing waits" from a flow whose deploy half alone answered is a
 * claim the page then takes back —
 * 11–28 s on a reload, and for as long as a project's changes are being read again (the owner,
 * 2026-09-30).
 */
export function flowStepsAwaiting(input: {
  /** Either half of its flow answered. */
  readonly read: boolean;
  /** Its changes half answered (`ZeropsProjectFlow.changesKnown`). */
  readonly changesKnown: boolean;
  /**
   * Its changes are not known and no read is out for them: its row says why rather than wait
   * forever.
   */
  readonly changesUnknown?: ChangesUnknown | undefined;
  /** Its read is out: an HQ is open, whose stream tells its changes. */
  readonly readOut: boolean;
}): { readonly steps: boolean; readonly changes: boolean } {
  const { read, changesKnown, changesUnknown, readOut } = input;
  const answered =
    changesUnknown === "unseen" || (read && (changesKnown || changesUnknown === "failed"));
  return { steps: readOut && !read, changes: readOut && !answered };
}

/**
 * Why a project's changes are not known, where they are not: HQ's refusal first — what this person
 * may not see is unseen however HQ answered — and nothing while HQ has not said.
 */
export function changesUnknownOf(input: {
  /** What HQ offers of the project's changes (`useChangeOffers`); `undefined` while unsaid. */
  readonly offers: { readonly readRefused: boolean } | undefined;
  /** Why HQ never told its changes (`ZeropsProjectFlow.changesFailure`). */
  readonly changesFailure: string | undefined;
}): ChangesUnknown | undefined {
  if (input.offers?.readRefused === true) return "unseen";
  return input.changesFailure === undefined ? undefined : "failed";
}

/** What a row says where its changes are not known. */
const CHANGES_UNKNOWN_LINE: { readonly [U in ChangesUnknown]: string } = {
  failed: "HQ didn’t answer",
  // The refusal (`changes_not_seen`) in Mate's access words: Full gives a project's changes.
  unseen: "Changes show with Full access",
};

/** The newest code change that landed — what a quiet row names. */
export function lastMergedCode(
  merged: ReadonlyArray<FlowPullRequest>,
): FlowPullRequest | undefined {
  return merged
    .filter((pull) => pull.kind === "code")
    .reduce<FlowPullRequest | undefined>(
      (newest, pull) =>
        newest === undefined || (pull.mergedAt ?? "") > (newest.mergedAt ?? "") ? pull : newest,
      undefined,
    );
}

/**
 * A Mate being created, in the words its card says while it comes up. One whose creation stopped
 * before the platform took it says that instead; its own view says why.
 */
export function comingMateLine(coming: GroupFlowComing): string {
  return coming.failed === true ? NOT_SET_UP_LINE : COMING_UP_LINE;
}

const STOP_TONE: Record<GroupFlowStopState, ServiceStatusToneId> = {
  checking: "off",
  empty: "off",
  deploying: "busy",
  deployed: "ok",
  failed: "failed",
};

const STOP_ROW_TONE: Record<"deploying" | "deployed" | "failed", GroupRowTone> = {
  deploying: "pending",
  deployed: "good",
  failed: "bad",
};

/**
 * What a stop runs, as its state word, the version it names and the tone of
 * its dot: `Deployed` · `e014b0e`. The word is the fact; the version may give
 * way where the line is short.
 */
export function stopLine(stop: GroupFlowStop): {
  readonly word: string;
  readonly version: string | undefined;
  readonly tone: ServiceStatusToneId;
} {
  if (stop.git !== undefined)
    return {
      word: stop.git.line,
      version: undefined,
      tone:
        stop.git.standing === "pushing"
          ? "busy"
          : stop.git.blocked || stop.git.standing === "partly"
            ? "attention"
            : "off",
    };
  const tone = STOP_TONE[stop.state];
  // Its own import still runs: set up first, as the menu says, before any first deploy.
  if (stop.firstDeploy?.kind === "setting-up")
    return { word: STAGE_SETTING_UP, version: undefined, tone: "busy" };
  switch (stop.state) {
    case "checking":
      return { word: stop.readLine ?? CHECKING_WHAT_RUNS, version: undefined, tone };
    case "empty": {
      // A stage that runs nothing says where its first deploy stands, where one was asked for.
      const first = firstDeployLine(stop.firstDeploy);
      return first === undefined
        ? { word: NOTHING_DEPLOYED, version: undefined, tone }
        : {
            word: first,
            version: undefined,
            tone: firstDeployTone(stop.firstDeploy),
          };
    }
    default:
      return {
        word: deployWord(STOP_ROW_TONE[stop.state]) ?? "",
        version: stop.version?.label,
        tone,
      };
  }
}

/** One Zerops project of a group, as the page already holds it. */
interface GroupMemberFacts {
  readonly projectStatus?: string | undefined;
  readonly services?: ReadonlyArray<PlatformService> | undefined;
  readonly projectId: string;
  readonly role: ZeropsEnvironmentRole | undefined;
  /** Its name under its application (`projectNameInApp`). */
  readonly name: string;
  /** Present where a Mate lives (`hasMate`). */
  readonly mate:
    | {
        readonly name: string;
        /** Its face reads `needs`. */
        readonly waiting: boolean;
        /** Its last run stopped on an error: its face reads `needs`, and it asks nothing. */
        readonly failed?: boolean;
        /** It works now — a turn, or helpers it started: its changes ask for nothing yet. */
        readonly working?: boolean;
        /**
         * Somebody has spoken into its conversation — `undefined` while that
         * is not known: its container is not connected, or its conversations
         * have not arrived yet.
         */
        readonly talked: boolean | undefined;
      }
    | undefined;
  readonly routes: ReadonlyArray<ZeropsPublicRoute>;
  /** The developer's services by hostname — the pairs `mateParts` looks for. */
  readonly hostnames: ReadonlyArray<string>;
  /** Its dev pools by hostname (`ZeropsEnvironmentServices.pools`); none while unread. */
  readonly pools?: ReadonlyArray<string>;
  /** The control plane's hostname (the zcp service), never a part. */
  readonly controlPlane?: string | undefined;
}

/** A group member as the group tree carries it: a candidate, with what its container serves. */
type GroupMemberCandidate = ZeropsCandidate & {
  readonly addresses?: ReadonlyArray<PublicAddress>;
  readonly services?: ZeropsEnvironmentServices;
};

/**
 * A group's members as `groupFlowInputOf` reads them, from the group tree's
 * environments — the projects page and the left menu hand it the same
 * candidates, so they cannot disagree about who is in a group or what a
 * Mate is doing. `activityOf` is the agent's activity (`agentActivity.ts`):
 * HQ's word or its socket's, read only while it is of now — its container
 * connected, or HQ holding it live — and never at rest; `conversationsRead` is
 * whether its container's conversations have arrived, so that no activity is
 * known to mean nobody has spoken to it.
 */
export function groupMemberFactsOf<T extends GroupMemberCandidate>(
  environments: ReadonlyArray<{
    readonly item: T;
    readonly role: ZeropsEnvironmentRole | undefined;
  }>,
  activityOf: (item: T) => ZeropsAgentActivity | undefined,
  conversationsRead: (item: T) => boolean,
  /** Whether a project's Mate waits on the viewer, as HQ says it (`waitsOnViewer`). */
  waitsOnViewer: (projectId: string) => boolean,
): ReadonlyArray<GroupMemberFacts> {
  return environments.map(({ item, role }) => {
    const activity = activityOfNow(activityOf(item));
    const connected =
      (item.group === "connected" && item.environmentId !== undefined) || activity !== undefined;
    return {
      projectStatus: item.project.status,
      services: item.services?.statuses,
      projectId: item.project.id,
      role,
      name: projectNameInApp(item.project),
      mate: hasMate(item)
        ? {
            name: projectNameInApp(item.project),
            // Waiting on an answer: its conversation's question. A change of its waiting for
            // review wears the same face (`mateFaceOf`) and is the flow's own step — *Review* —
            // never "waiting on an answer". Another's Mate waits on its owner, not the viewer.
            waiting: waitsOnViewer(item.project.id) && mateFaceFor(connected, activity) === "needs",
            ...(connected && activity?.kind === "failed" ? { failed: true } : {}),
            ...(connected && activity?.face === "working" ? { working: true } : {}),
            talked: !connected
              ? undefined
              : activity !== undefined
                ? activity.subject !== undefined
                : conversationsRead(item)
                  ? false
                  : undefined,
          }
        : undefined,
      routes: (item.addresses ?? []).filter(({ state }) => state === "live"),
      hostnames: item.services?.hostnames ?? [],
      pools: item.services?.pools ?? [],
      controlPlane: item.service?.name,
    };
  });
}

/** The part of a group's project flow `groupFlow` reads. */
export interface GroupFlowReads {
  /** The Mate tier as `main` holds it (`servicePairs`); `undefined` while unread. */
  readonly mateTier?: string | undefined;
  readonly environments: ReadonlyArray<EnvironmentRow>;
  readonly ladder?: { readonly mainStages: ReadonlyArray<Pick<EnvironmentRow, "id">> } | undefined;
  /** Environments HQ sent that this build cannot read; absent where the menu holds none. */
  readonly unreadEnvironments?: ReadonlyArray<UnreadEnvironment>;
  readonly pullRequests: ReadonlyArray<FlowPullRequest>;
  readonly merged: ReadonlyArray<FlowPullRequest>;
  readonly release: {
    readonly gate: ReleaseGate;
    readonly suggestion: string;
    /** The release on its way; the menu, which is told only whether Release is offered, has none. */
    readonly inFlight?: string | undefined;
    /** What it would put live, per comparison HQ answered (`Moved`). */
    readonly contents: ReadonlyArray<Moved>;
    readonly summary?: GroupFlowInput["release"]["summary"];
    /** Production's services whose commit cannot be told. */
    readonly untold: ReadonlyArray<string>;
  };
  /** Its production deployed outside Mate, from its environment list (`ZeropsProjectFlow.outside`). */
  readonly outside?: HqOutsideEnvironment | undefined;
}

/**
 * A Mate row's parts (`mateParts`, the reader the Sites lists and the Browser page share) and its
 * stage addresses among them, one per part with a public stage, by its real hostname. Its leases are
 * not read here: a pool part's stage is what the row offers.
 */
function mateRowParts(
  member: GroupMemberFacts,
  tier: string | undefined,
): { readonly parts: ReadonlyArray<MatePart>; readonly previews: ReadonlyArray<GroupFlowPreview> } {
  const { parts } = mateParts({
    services: member.hostnames.map((hostname) => ({ hostname })),
    routes: member.routes,
    controlPlane: member.controlPlane,
    pools: member.pools,
    tier,
  });
  return {
    parts,
    previews: parts.flatMap((part) =>
      part.preview?.url === undefined
        ? []
        : [{ service: part.preview.service, url: part.preview.url }],
    ),
  };
}

/** A release is not offered on a flow nobody has read: there is no gate to open. */
const FLOW_NOT_READ: ReleaseGate = {
  allowed: false,
  reason: "This project has not been read yet.",
};

const STOP_TIER: Partial<Record<ZeropsEnvironmentRole, GroupEnvironmentTier>> = {
  stage: "stage",
  prod: "production",
};

/** What `groupFlow` is told of a release: how many changes it would put live, and how sure. */
function releaseInputOf(release: GroupFlowReads["release"]): GroupFlowInput["release"] {
  const { total, atLeast } = release.summary ?? releaseContentsSummary(release.contents);
  return {
    gate: release.gate,
    suggestion: release.suggestion,
    waiting: total,
    summary: release.summary,
    waitingAtLeast: atLeast,
    untold: release.untold,
    inFlight: release.inFlight,
  };
}

/**
 * `groupFlow`'s input, from what the page holds: the group tree's members and
 * its creations under way, the account-wide project flow (`undefined` while
 * unread) and the platform's pushed deployments.
 *
 * What `main` holds is not read here (`mainHasCode`, `mainHead` stay
 * `undefined`), nor anywhere else: a merged code change is the page's one
 * proof of code.
 */
export function groupFlowInputOf(input: {
  readonly groupId: string;
  readonly members: ReadonlyArray<GroupMemberFacts>;
  readonly flow: GroupFlowReads | undefined;
  /** `undefined` where the platform's pushed answer is not held at all: every stop unread. */
  readonly deployments: ReadonlyMap<string, Shown<Deployment>> | undefined;
  /** The group's creations under way (the group tree's `pending`). */
  readonly pending: ReadonlyArray<ZeropsGroupPendingMember>;
  /** The application's places (`applicationPlaces`); `undefined` while HQ has not told them. */
  readonly places: ReadonlyArray<ApplicationPlace> | undefined;
}): GroupFlowInput {
  const { flow } = input;
  // A stop's addresses are its place's: HQ says which places exist, the projection where each answers.
  const addressesOf = (environmentId: string | undefined) =>
    input.places?.find((place) => place.environmentId === environmentId)?.addresses ?? [];
  const listedIds = new Set(input.members.map((member) => member.projectId));
  return {
    groupId: input.groupId,
    mates: input.members.flatMap((member) =>
      member.mate === undefined
        ? []
        : [
            {
              projectId: member.projectId,
              name: member.mate.name,
              ...mateRowParts(member, flow?.mateTier),
              waiting: member.mate.waiting,
              ...(member.mate.failed === true ? { failed: true } : {}),
              ...(member.mate.working === true ? { working: true } : {}),
              // Unknown is not spoken to as far as the flow can say; where a
              // group is drawn waits for it (`groupPlacement`).
              talked: member.mate.talked ?? false,
            },
          ],
    ),
    pullRequests: flow?.pullRequests ?? [],
    merged: flow?.merged ?? [],
    mainStages: flow?.ladder?.mainStages,
    stops: [
      ...input.members.flatMap((member) => {
        const tier = member.role === undefined ? undefined : STOP_TIER[member.role];
        if (tier === undefined) return [];
        const row = flow?.environments.find(
          (entry) => entry.target.kind === "zerops" && entry.target.projectId === member.projectId,
        );
        return [
          {
            id: row?.id ?? member.projectId,
            projectStatus: member.projectStatus,
            services: member.services,
            name: row?.name ?? member.name,
            tier,
            row,
            deployment: input.deployments?.get(member.projectId),
            addresses: addressesOf(row?.id),
          },
        ];
      }),
      // An environment HQ records that no member of the group tree stands for — delivered to a Git
      // branch, or a Zerops project the account does not list — is its row alone, as the project's
      // *Environments* draws it.
      ...(flow?.environments ?? []).flatMap((row) => {
        const { target } = row;
        if (target.kind === "zerops" && listedIds.has(target.projectId)) return [];
        return [
          {
            id: row.id,
            name: row.name,
            tier: row.tier,
            row,
            deployment:
              target.kind === "zerops" ? input.deployments?.get(target.projectId) : undefined,
            addresses: addressesOf(row.id),
          },
        ];
      }),
    ],
    release:
      flow === undefined
        ? { gate: FLOW_NOT_READ, suggestion: "", waiting: 0, waitingAtLeast: false, untold: [] }
        : releaseInputOf(flow.release),
    mainHasCode: undefined,
    mainHead: undefined,
    pending: input.pending,
    unread: flow?.unreadEnvironments ?? [],
    outside: flow?.outside,
  };
}

/** A Mate's activity as a project's row reads it (`agentActivity.ts`). */
export interface RowMateActivity {
  readonly name: string;
  /** It is on a turn now: its face says so, and its line says what on. */
  readonly working: boolean;
  readonly outcome?: string;
  readonly state?: string;
  /** What it is on, or was last on; absent before anybody spoke to it. */
  readonly subject: string | undefined;
  /** When it last did something. */
  readonly at: string | undefined;
}

/**
 * A project row's second line: the one thing that needs the person, as a full sentence (its verb
 * at the row's end), else the latest meaningful fact — never a word for nothing.
 */
type ProjectRowLine =
  | {
      readonly kind: "needs-you";
      readonly text: string;
      /** The change it names, by its title. */
      readonly detail?: string;
      readonly tone: ServiceStatusToneId;
    }
  /** A deploy or a release on its way. */
  | { readonly kind: "under-way"; readonly text: string }
  /** What a Mate is on (working), or was last on. */
  | {
      readonly kind: "mate";
      readonly mate: string;
      readonly text: string;
      readonly at?: string;
      readonly request?: string;
      readonly state?: string;
    }
  /** A change: open, or the last that landed. */
  | { readonly kind: "change"; readonly text: string; readonly at?: string }
  | { readonly kind: "first-task"; readonly text: string }
  /** Its reads are out: the line holds its place and claims nothing. */
  | { readonly kind: "pending" }
  /** Its changes are not known (`ChangesUnknown`): nothing about them is claimed, and it says why. */
  | { readonly kind: "unread"; readonly text: string }
  | { readonly kind: "none" };

/** The steps a Mate's own state decides: known without the project's reads. */
const MATE_STEPS: ReadonlySet<GroupNextStepKind> = new Set(["answer-mate", "fix-mate"]);

function newer(a: string | undefined, b: string | undefined): boolean {
  if (a === undefined) return false;
  if (b === undefined) return true;
  return Date.parse(a) > Date.parse(b);
}

/** A stage with a deploy on its way, as the row says it: its run, or its first deploy's word. */
function stageUnderWay(stages: ReadonlyArray<GroupFlowStop>): string | undefined {
  for (const stage of stages) {
    if (stage.state === "deploying") return `Deploying ${stage.name}…`;
    const line = stopLine(stage);
    if (line.tone === "busy") return `${stage.name}: ${line.word}`;
  }
  return undefined;
}

export function projectRowLine(input: {
  readonly flow: GroupFlow;
  readonly lastMerged: FlowPullRequest | undefined;
  readonly activities: ReadonlyArray<RowMateActivity>;
  /** The project's reads answered (`flowStepsAwaiting`): its next step is known. */
  readonly settled: boolean;
  /** Why its changes are not known, where they are not (`changesUnknownOf`). */
  readonly changesUnknown?: ChangesUnknown | undefined;
}): ProjectRowLine {
  const { flow, activities } = input;
  const step = flow.nextStep;
  const needsYou = (): ProjectRowLine => {
    const target = step.target;
    const pull =
      target?.kind === "change"
        ? flow.pullRequests.find(
            (entry) =>
              entry.pull.repository === target.repository && entry.pull.number === target.number,
          )?.pull
        : undefined;
    return {
      kind: "needs-you",
      text: step.text,
      ...(pull === undefined ? {} : { detail: displayChangeTitle(pull) }),
      tone: nextStepTone(step.kind),
    };
  };
  if (MATE_STEPS.has(step.kind)) return needsYou();
  if (!input.settled) return { kind: "pending" };
  // A failed deploy is the deploy half's to say; everything else waits on the changes HQ keeps.
  if (input.changesUnknown !== undefined)
    return step.kind === "fix-deploy"
      ? needsYou()
      : { kind: "unread", text: CHANGES_UNKNOWN_LINE[input.changesUnknown] };
  if (nextStepAwaitsSomebody(step.kind)) return needsYou();

  const { production } = flow;
  if (production.kind === "creating") return { kind: "under-way", text: production.line };
  if (production.kind === "releasing")
    return { kind: "under-way", text: releaseInFlightReason(production.tag) };
  if (production.kind === "deploying") return { kind: "under-way", text: "Deploying production…" };
  const stage = stageUnderWay(flow.stages);
  if (stage !== undefined) return { kind: "under-way", text: stage };

  const working = activities.find((mate) => mate.working && mate.subject !== undefined);
  if (working?.subject !== undefined)
    return { kind: "mate", mate: working.name, text: working.subject };

  const open = flow.pullRequests[0]?.pull;
  if (open !== undefined) return { kind: "change", text: `#${String(open.number)} ${open.title}` };

  const merged = input.lastMerged;
  const lastTalk = activities
    .filter((mate) => mate.subject !== undefined || mate.outcome !== undefined)
    .reduce<RowMateActivity | undefined>(
      (latest, mate) => (latest === undefined || newer(mate.at, latest.at) ? mate : latest),
      undefined,
    );
  if (
    lastTalk !== undefined &&
    (lastTalk.subject !== undefined || lastTalk.outcome !== undefined) &&
    (merged === undefined || newer(lastTalk.at, merged.mergedAt))
  )
    return {
      kind: "mate",
      mate: lastTalk.name,
      text: (lastTalk.outcome ?? lastTalk.subject)!,
      ...(lastTalk.outcome === undefined
        ? {}
        : {
            ...(lastTalk.subject === undefined ? {} : { request: lastTalk.subject }),
            ...(lastTalk.state === undefined ? {} : { state: lastTalk.state }),
          }),
      ...(lastTalk.at === undefined ? {} : { at: lastTalk.at }),
    };
  if (merged !== undefined)
    return {
      kind: "change",
      text: `Merged #${String(merged.number)} ${merged.title}`,
      ...(merged.mergedAt === undefined ? {} : { at: merged.mergedAt }),
    };
  if (step.kind === "first-task") return { kind: "first-task", text: step.text };
  return { kind: "none" };
}

/**
 * The row's Mates' activity, as each one's menu row reads it (`useMateRowActivity`): HQ's word or
 * its socket's. A word at rest (`activityOfNow`) — HQ's last of a Mate it holds no live link of,
 * a kept shell gone quiet — still names its last task, and never says it works while its face
 * sleeps.
 */
export function rowMateActivitiesOf<T>(
  mates: ReadonlyArray<{ readonly item: T; readonly name: string }>,
  activityOf: (item: T) => ZeropsAgentActivity | undefined,
): ReadonlyArray<RowMateActivity> {
  return mates.flatMap(({ item, name }) => {
    const activity = activityOf(item);
    if (activity === undefined) return [];
    const now = activityOfNow(activity) !== undefined;
    return [
      {
        name,
        working: now && activity.kind === "working",
        subject: activity.subject,
        ...(!now || activity.kind !== "working"
          ? activity.snippet === undefined
            ? {}
            : {
                outcome: activity.snippet,
                // At rest on another Mate's answer, the state says whose it waits for.
                state: now
                  ? (answerAwaitedWords(activity) ?? activity.status?.label ?? "Last reply")
                  : "Last known reply",
              }
          : {}),
        at: activity.at,
      },
    ];
  });
}

/**
 * The overview paints with the menu, at HQ's first answer (`MenuTreeState`), and stays: HQ's word
 * once known is never taken back. Each card fills in its projects' names, services, versions and
 * addresses as those reads arrive, and the listing says itself how far it is read. A failed read
 * or an unresponsive Zerops connection paints at once the page that says so.
 */
export function overviewPaints(input: {
  readonly listing: Shown<unknown>;
  /** Where HQ's word on the organization stands, as the menu's tree says it. */
  readonly menu: MenuTreeState;
  /** The account's line says Zerops isn't answering. */
  readonly troubled: boolean;
}): boolean {
  const { listing } = input;
  if (input.troubled) return true;
  if (listing.state === "failed" || listing.state === "withheld" || listing.state === "gone")
    return true;
  return input.menu !== "loading";
}
