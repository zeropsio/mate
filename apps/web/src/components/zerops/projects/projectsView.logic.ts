/**
 * The overview's decisions over `groupFlow` — why a project's changes are not known, a stop's
 * line, the containers' one line — the words and the placement, not the pixels. The cards' order
 * is the person's (`projectOrderPreference.ts`), and nothing reorders them.
 */

import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { mateParts, type MatePart } from "@t3tools/client-runtime/zerops/mateParts";
import {
  deployWord,
  firstDeployLine,
  STAGE_SETTING_UP,
  firstDeployTone,
  hasMate,
  type FlowPullRequest,
  type GroupFlowComing,
  type GroupFlowMate,
  type GroupFlowInput,
  type GroupFlowStop,
  type GroupFlowStopState,
  type GroupRowTone,
  type ZeropsEnvironmentServices,
  type ZeropsGroupPendingMember,
  type ZeropsPublicRoute,
} from "@t3tools/client-runtime/zerops";
import { CHECKING_WHAT_RUNS, NOTHING_DEPLOYED } from "@t3tools/client-runtime/zerops/flow";
import { projectShownInScope } from "~/zerops/mateScope";
import type { Shown } from "@t3tools/client-runtime/zerops/knowledge";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";

import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import {
  activityOfNow,
  mateFaceFor,
  type ApplicationFlow,
  type ZeropsAgentActivity,
} from "@t3tools/client-runtime/data";
import type { MateRowFacts } from "@t3tools/client-runtime/data/projections/mate";
import type { ZeropsRowAction } from "../ZeropsProjectRow.logic";
import type { PublicAddress } from "@t3tools/client-runtime/data/projections/place";
import { COMING_UP_LINE, NOT_SET_UP_LINE, type MenuTreeState } from "@t3tools/client-runtime/data";

/** The page's URL: `/zerops?group=<groupId>` opens that project's row. */
/**
 * The overview's filter (the owner, 2026-10-12: "we are maybe missing some filters like 'waiting
 * on your' at the top"): the projects where something waits on the viewer, where something runs
 * now, or the viewer's own.
 */
export type OverviewShow = "waiting" | "working" | "mine";

export interface ProjectsSearch {
  /** The group whose row opens and scrolls into view. */
  readonly group?: string;
  /** Which projects show; every one without it. */
  readonly show?: OverviewShow;
}

/** `/zerops?group=<groupId>&show=waiting|working|mine`; anything else is the list as it stands. */
export function parseProjectsSearch(raw: Record<string, unknown>): ProjectsSearch {
  const group = typeof raw.group === "string" && raw.group.length > 0 ? raw.group : undefined;
  const show =
    raw.show === "waiting" || raw.show === "working" || raw.show === "mine" ? raw.show : undefined;
  return {
    ...(group === undefined ? {} : { group }),
    ...(show === undefined ? {} : { show }),
  };
}

/**
 * Where Overview's door opens it (the menu's grid, the rail's, ⌥0): on Needs you while anything
 * waits on the viewer, on All when nothing does — the count on the door says which.
 */
export function overviewDoor(waiting: number): ProjectsSearch {
  return waiting > 0 ? { show: "waiting" } : {};
}

/** Whether a project's card shows under the overview's filter. */
export function overviewKeeps(input: {
  readonly show: OverviewShow | undefined;
  /** Something of it waits on the viewer: a Mate of theirs asks, a change or a release waits. */
  readonly waits: boolean;
  /** Something of it runs now (`projectWorks`). */
  readonly works: boolean;
  /** A Mate of it is the viewer's, as HQ records it. */
  readonly mine: boolean;
  /** A Mate holds it, anyone's. */
  readonly held: boolean;
}): boolean {
  if (input.show === "waiting") return input.waits;
  if (input.show === "working") return input.works;
  if (input.show === "mine") {
    return projectShownInScope("mine", {
      mates: input.mine ? 1 : 0,
      held: input.held,
      active: false,
    });
  }
  return true;
}

/**
 * Whether a project runs now, as *Working* lists it: a Mate of it whose own conversation moves (its
 * menu row's answer, `GroupFlowMate.working`), or one of whose crews moves by its pulse (its row's
 * `crewWorks`). A crew's pulse spans the moments between its crewmates' turns, so its project stays
 * listed through a run; a Mate's own conversation leaves the list when its turn ends, as a card
 * leaves Needs you once answered.
 */
export function projectWorks(
  mates: ReadonlyArray<Pick<GroupFlowMate, "projectId" | "working">>,
  crewWorks: (projectId: string) => boolean,
): boolean {
  return mates.some((mate) => mate.working === true || crewWorks(mate.projectId));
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

/**
 * The overview's order once its cards stood (`held`, by id) kept against the order its reads give
 * now (`desired`, `overviewOrder`'s): a card never moves for a wait that lands later, which its
 * card marks in place, and a revisit finds the cards where it left them. A card gone drops out;
 * one new stands where `desired` puts it, before the next card it already holds. Nothing held:
 * `desired` as it is.
 */
export function keptOrder(
  held: ReadonlyArray<string> | undefined,
  desired: ReadonlyArray<string>,
): ReadonlyArray<string> {
  if (held === undefined) return desired;
  const wanted = new Set(desired);
  const kept = held.filter((id) => wanted.has(id));
  const placed = new Set(kept);
  desired.forEach((id, at) => {
    if (placed.has(id)) return;
    const next = desired.slice(at + 1).find((later) => placed.has(later));
    kept.splice(next === undefined ? kept.length : kept.indexOf(next), 0, id);
    placed.add(id);
  });
  return kept;
}

/** One of the overview's filters: its words, and how many projects it holds when any. */
interface OverviewFilterTab {
  readonly show: OverviewShow | undefined;
  readonly label: string;
  readonly count: number | undefined;
}

/**
 * The overview's filters as offered: All, then Needs you — counting the things that wait on
 * the viewer, as the menu's badge does (`useViewerWaits`) — then Mine and Working, counting the
 * projects each holds; each says nothing at none (a zero names nothing to look at). A role that
 * never has a Mate of its own (`ownsMates` false: no project, so no Mate, to make) is offered
 * neither Needs you nor Mine while it could not fill them — Needs you comes when something does
 * wait — and the one an address opened stays. Working is offered wherever the filters stand: a
 * colleague's Mate at work fills it for anyone. It stands last, so its count, coming and going as
 * Mates work, moves no other filter.
 */
export function overviewFilterTabs(input: {
  /** How many things wait on the viewer (`useViewerWaits().items`), not how many projects. */
  readonly waiting: number;
  /** How many projects run now (`projectWorks`). */
  readonly working: number;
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
    { show: "working", label: "Working", count: counted(input.working), fills: true },
  ];
  const offered = filters
    .filter((filter) => filter.fills || filter.show === input.show)
    .map(({ show, label, count }) => ({ show, label, count }));
  return offered.length === 0
    ? []
    : [{ show: undefined, label: "All", count: undefined }, ...offered];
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
  readonly projectId: string;
  /** Present where a Mate lives (`mateRow.mate`). */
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
type GroupMemberCandidate = ZeropsCandidate;

/**
 * What a member's project holds (`candidateHoldingAtom`): read per project, beside the listing,
 * so one project's answer re-derives that project's group only.
 */
export interface GroupMemberHolding {
  readonly addresses?: ReadonlyArray<PublicAddress>;
  readonly services?: ZeropsEnvironmentServices;
}

/**
 * A group's members as `groupFlowInputOf` reads them, from the group tree's
 * environments — the projects page and the left menu hand it the same
 * candidates, so they cannot disagree about who is in a group or what a
 * Mate is doing. Whether a member is a Mate, is up and waits on the viewer is
 * its row's (`mateRow`); `activityOf` is the agent's activity (`agentActivity.ts`):
 * HQ's word or its socket's, read only while it is of now, and never at rest;
 * `conversationsRead` is whether its container's conversations have arrived, so
 * that no activity is known to mean nobody has spoken to it.
 */
export function groupMemberFactsOf<T extends GroupMemberCandidate>(
  environments: ReadonlyArray<{ readonly item: T }>,
  activityOf: (item: T) => ZeropsAgentActivity | undefined,
  conversationsRead: (item: T) => boolean,
  /** Each project's row (`mateRow`), by its id; none while unread. */
  rowOf: (
    projectId: string,
  ) => Pick<MateRowFacts, "mate" | "up" | "actsForViewer" | "name"> | undefined,
  /** Each project's addresses and services, by its id; empty while unread. */
  holdingOf: (projectId: string) => GroupMemberHolding,
): ReadonlyArray<GroupMemberFacts> {
  return environments.map(({ item }) => {
    const activity = activityOfNow(activityOf(item));
    const row = rowOf(item.project.id);
    const holding = holdingOf(item.project.id);
    const connected = row?.up === true;
    return {
      projectId: item.project.id,
      mate:
        row?.mate === true
          ? {
              name: row.name,
              // Waiting on an answer: its conversation's question. A change of its waiting for
              // review wears the same face (`mateFaceOf`) and is the flow's own step — *Review* —
              // never "waiting on an answer". Another's Mate waits on its owner, not the viewer.
              waiting: row.actsForViewer && mateFaceFor(connected, activity) === "needs",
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
      routes: (holding.addresses ?? []).filter(({ state }) => state === "live"),
      hostnames: holding.services?.hostnames ?? [],
      pools: holding.services?.pools ?? [],
      controlPlane: item.service?.name,
    };
  });
}

/**
 * A Mate row's parts (`mateParts`, the reader the Sites lists and the Browser page share). Its
 * leases are not read here: a pool part's stage is what the row offers.
 */
function mateRowParts(
  member: GroupMemberFacts,
  tier: string | undefined,
): { readonly parts: ReadonlyArray<MatePart> } {
  const { parts } = mateParts({
    services: member.hostnames.map((hostname) => ({ hostname })),
    routes: member.routes,
    controlPlane: member.controlPlane,
    pools: member.pools,
    tier,
  });
  return { parts };
}

/**
 * `groupFlow`'s input: the application's flow as the store answers it (`applicationFlow`), with the
 * group tree's Mates and its creations under way.
 *
 * What `main` holds is not read (`mainHasCode`, `mainHead` stay `undefined`), here or anywhere
 * else: a merged code change is the page's one proof of code.
 */
export function groupFlowInputOf(input: {
  readonly groupId: string;
  readonly members: ReadonlyArray<GroupMemberFacts>;
  readonly flow: ApplicationFlow;
  /** The group's creations under way (the group tree's `pending`). */
  readonly pending: ReadonlyArray<ZeropsGroupPendingMember>;
}): GroupFlowInput {
  const { mateTier, ...flow } = input.flow;
  return {
    ...flow,
    groupId: input.groupId,
    // A Stage with its own Mate is listed as the Mate and again as the Stage HQ records: one card.
    mates: input.members.flatMap((member, index) =>
      member.mate === undefined ||
      input.members.findIndex(
        (other) => other.mate !== undefined && other.projectId === member.projectId,
      ) !== index
        ? []
        : [
            {
              projectId: member.projectId,
              name: member.mate.name,
              ...mateRowParts(member, mateTier),
              waiting: member.mate.waiting,
              ...(member.mate.failed === true ? { failed: true } : {}),
              ...(member.mate.working === true ? { working: true } : {}),
              // Unknown is not spoken to as far as the flow can say; where a
              // group is drawn waits for it (`groupPlacement`).
              talked: member.mate.talked ?? false,
            },
          ],
    ),
    pending: input.pending,
  };
}

/**
 * The overview paints once HQ has answered, as the menu does (`MenuTreeState`), and the account's
 * projects are listed, and stays: HQ's word once known is never taken back. On HQ's answer alone no
 * application had a Mate yet, so every project was drawn under Other projects, then again as cards.
 * Each card fills in its projects' names, services, versions and addresses as those reads arrive,
 * and the listing says itself how far it is read. A failed read or an unresponsive Zerops
 * connection paints at once the page that says so.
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
  return input.menu !== "loading" && listing.state === "known";
}
