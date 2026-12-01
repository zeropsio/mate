/**
 * The landings of a conversation's Mate, and the ones its timeline places.
 *
 * A Mate's message is frozen when it is written, so what it said about a change
 * stops being true the moment somebody merges (the owner, 2026-09-20). The chip
 * inside the message says where the change stands now; the timeline says when it
 * moved, in the place a person reads the work in order.
 *
 * The Mate's application's landed changes are read while its conversation is
 * drawn, and `changeLandedEvents` keeps the ones belonging to this Mate.
 * Outside a Zerops session there is no Mate, and it takes nothing.
 *
 * A Mate has many conversations and its landings are all of theirs. The Mate is
 * told of every one; a timeline places only the ones its own messages named
 * (the owner, 2026-09-24: a long conversation opened on a stack of landings that
 * "belong to the previous conversations").
 */
import { useAtomValue } from "@effect/atom-react";
import { changeDiscussion, discussionDemand } from "@t3tools/client-runtime/data";
import {
  changeLandedEvents,
  changeNoticeRows,
  changeOfNumber,
  changesByNumber,
  linkedChanges,
  namedChangeNumbers,
  productionRelease,
  readZeropsMembership,
  releaseCreationsFailed,
  releaseEndedEvents,
  releaseFailure,
  servedPlaces,
  type ChangeLandedEvent,
  type ChangeNoticeRow,
  type ChangesByNumber,
  type ServedPlace,
  type ProductionLive,
  type ReleaseEndedEvent,
} from "@t3tools/client-runtime/zerops";
import { changesLeftIn, type ZeropsTimelineEntry } from "@t3tools/client-runtime/zerops/model";
import type { MateMessageItem } from "@t3tools/contracts";
import type { ChangeLink, HqChange, HqChangeComment } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import type { ReleaseHistory } from "@t3tools/shared/hqRelease";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, useState } from "react";

import { sameValue } from "../lib/sameValue";
import { useAccountDataOptional } from "./accountData";
import { useProductionAddresses } from "./useProductionAddresses";
import {
  useAppsChanges,
  useAppsEnvironments,
  useCompactProjectFlows,
  useHqAddress,
} from "./projectFlows";
import { useHqAppDetailHold, useHqAppDetails } from "./useHqAppDetail";
import {
  useHeldZeropsDetailCandidates,
  useZeropsDetailListingPending,
} from "./useZeropsCandidates";
import { useZeropsSession } from "./ZeropsSessionProvider";

const NONE: ReadonlyArray<ChangeLandedEvent> = [];
const NO_CHANGE_NOTICES: ReadonlyArray<ChangeNoticeRow> = [];

/**
 * Holds the application detail of the Mate that lives in `environmentId` while its conversation is
 * drawn: its landings are that detail's, and nothing else holds it for a conversation.
 */
export function useZeropsMateAppDetailHold(environmentId: string | null | undefined): void {
  const rows = useHeldZeropsDetailCandidates();
  const mate =
    environmentId === null || environmentId === undefined
      ? undefined
      : rows.find((candidate) => String(candidate.environmentId) === environmentId);
  const groupId = mate === undefined ? undefined : readZeropsMembership(mate.project).groupId;
  useHqAppDetailHold(groupId === undefined || groupId === null ? [] : [groupId]);
}

const NO_APPS: ReadonlyArray<string> = [];

/**
 * The Mate that lives in `environmentId`, as the listing has it. A listing row names its
 * environment only while its link is up, so the project found last stands in while the same
 * environment is asked for and its link is down: what a conversation shows of its application (a
 * landed change, how a release ended) stays in its timeline through a reconnect instead of
 * leaving it and coming back, moving everything under it twice.
 */
function useMateOfEnvironment(environmentId: string | null | undefined) {
  const rows = useHeldZeropsDetailCandidates();
  const linked = rows.find((row) => String(row.environmentId) === environmentId);
  const [last, setLast] = useState<
    { readonly environmentId: string; readonly projectId: string } | undefined
  >(undefined);
  if (
    linked !== undefined &&
    typeof environmentId === "string" &&
    (last?.environmentId !== environmentId || last.projectId !== linked.project.id)
  )
    setLast({ environmentId, projectId: linked.project.id });
  if (linked !== undefined) return linked;
  return last !== undefined && last.environmentId === environmentId
    ? rows.find((row) => row.project.id === last.projectId)
    : undefined;
}

export function useZeropsChangeLandedEvents(
  environmentId: string | null | undefined,
): ReadonlyArray<ChangeLandedEvent> {
  const mate = useMateOfEnvironment(environmentId);
  // Only the Mate's own application's changes are read, while its conversation is drawn.
  const groupId = mate === undefined ? undefined : readZeropsMembership(mate.project).groupId;
  const appIds = useMemo(() => (groupId === undefined ? NO_APPS : [groupId]), [groupId]);
  const { changes } = useAppsChanges(appIds);
  return useMemo(() => {
    if (mate === undefined || groupId === undefined) return NONE;
    const events = changeLandedEvents(
      [...changes.values()].flatMap((app) => [...app.merged]),
      mate.project.id,
      groupId,
    );
    return events.length === 0 ? NONE : events;
  }, [changes, groupId, mate]);
}

/**
 * Whether what the conversation of the Mate that lives in `environmentId` shows from its
 * application's flow — its changes landing, its releases ending — is as read as it will be soon.
 * Its list waits a moment for it, out of sight (`MessagesTimeline`'s `flowRead`), only where a flow
 * row can still come: the listing still on its way, or the Mate in an application whose detail HQ
 * is reading now. HQ's answer or refusal, its link refused or down, a listing that has answered
 * without naming the Mate, a Mate in no application and a page outside a Zerops session wait for
 * nothing.
 */
export function useZeropsFlowRead(environmentId: string | null | undefined): boolean {
  const signedIn = useZeropsSession().status === "signed-in";
  const listingPending = useZeropsDetailListingPending();
  const mate = useMateOfEnvironment(environmentId);
  const groupId = mate === undefined ? undefined : readZeropsMembership(mate.project).groupId;
  const appIds = useMemo(() => (groupId == null ? NO_APPS : [groupId]), [groupId]);
  const detail = useHqAppDetails(appIds)[groupId ?? ""];
  if (!signedIn || environmentId == null) return true;
  if (mate === undefined) return !listingPending;
  if (groupId == null) return true;
  return (
    detail !== undefined &&
    (detail.read === "read" ||
      detail.failure !== null ||
      detail.unavailableReason !== undefined ||
      (!detail.live && detail.downSince !== undefined))
  );
}

/**
 * The release the application's production runs, and where it answers, for the Mate that lives in
 * `environmentId`: what its next turn is told once that release is newer than its last words
 * (`productionTurnNotes`). None outside an application, or before a release runs there.
 */
export function useZeropsProductionLive(
  environmentId: string | null | undefined,
): ProductionLive | undefined {
  const mate = useMateOfEnvironment(environmentId);
  const groupId = mate === undefined ? undefined : readZeropsMembership(mate.project).groupId;
  const appIds = useMemo(() => (groupId === undefined ? NO_APPS : [groupId]), [groupId]);
  const live = productionRelease(useCompactProjectFlows(appIds).flows.get(groupId ?? ""));
  const address = useProductionAddresses(live?.projectId)[0]?.url;
  const tag = live?.tag;
  const taggedAt = live?.taggedAt;
  const rollbackOf = live?.rollbackOf;
  return useMemo(
    () =>
      tag === undefined || taggedAt === undefined
        ? undefined
        : { tag, taggedAt, rollbackOf, address },
    [address, rollbackOf, tag, taggedAt],
  );
}

/**
 * The production and stage of the Mate's application in `environmentId` whose addresses its agent
 * hears of (`servedPlaces`); none outside an application.
 */
export function useZeropsServedPlaces(
  environmentId: string | null | undefined,
): ReadonlyArray<ServedPlace> {
  const mate = useMateOfEnvironment(environmentId);
  const groupId = mate === undefined ? undefined : readZeropsMembership(mate.project).groupId;
  const appIds = useMemo(() => (groupId === undefined ? NO_APPS : [groupId]), [groupId]);
  const environments = useCompactProjectFlows(appIds).flows.get(groupId ?? "")?.environments;
  return useMemo(
    () => (environments === undefined ? NO_PLACES : servedPlaces(environments)),
    [environments],
  );
}
const NO_PLACES: ReadonlyArray<ServedPlace> = [];

type SaidMessage = {
  readonly text: string;
  readonly createdAt: string;
  readonly mateMessage?: MateMessageItem | undefined;
};

type MateChange = Pick<HqChange, "repo" | "number" | "mateProjectId">;
type MateChanges = ChangesByNumber<MateChange>;

/**
 * Messages are immutable and the list is re-read on every streamed token, so each message is
 * scanned once per official HQ; its numbers are looked up among the changes known now.
 */
const mentionsByMessage = new WeakMap<
  SaidMessage,
  {
    readonly hqAddress: string | undefined;
    readonly changes: ReadonlyArray<string>;
    readonly numbers: ReadonlyArray<string>;
  }
>();

/** What the message names: each change it links at the official HQ, and each bare `#N`. */
function mentionsOf(message: SaidMessage, hqAddress: string | undefined) {
  const cached = mentionsByMessage.get(message);
  if (cached !== undefined && cached.hqAddress === hqAddress) return cached;
  const mentions = {
    hqAddress,
    changes: linkedChanges(message.text, hqAddress).map(
      (link) => `${link.repo}#${String(link.number)}`,
    ),
    numbers: namedChangeNumbers(message.text),
  };
  mentionsByMessage.set(message, mentions);
  return mentions;
}

/** The changes of the Mate's project HQ shows this reader, as a message can number them. */
export function mateChangesByNumber(
  changes: ReadonlyArray<MateChange> | undefined,
  mateProjectId: string | undefined,
): MateChanges {
  return changesByNumber(
    mateProjectId === undefined
      ? []
      : (changes ?? []).filter((change) => change.mateProjectId === mateProjectId),
  );
}

/**
 * The changes a conversation names, as `repo#number`: the ones its runs left, the ones its messages
 * link, and each of its Mate's `byNumber` that a bare `#N` of a message can only mean.
 */
function conversationChanges(
  messages: ReadonlyArray<SaidMessage>,
  hqAddress: string | undefined,
  left: ReadonlySet<string>,
  byNumber: MateChanges,
): ReadonlySet<string> {
  const named = new Set(left);
  for (const message of messages) {
    const { changes, numbers } = mentionsOf(message, hqAddress);
    for (const key of changes) named.add(key);
    for (const number of numbers) {
      const change = changeOfNumber(byNumber, number);
      if (change !== undefined) named.add(`${change.repo}#${number}`);
    }
  }
  return named;
}

/** A conversation places only reader-visible facts about changes it named. */
export function conversationChangeNotices(
  notices: ReadonlyArray<ChangeNoticeRow>,
  messages: ReadonlyArray<SaidMessage>,
  hqAddress: string | undefined,
  left: ReadonlySet<string>,
  byNumber: MateChanges,
): ReadonlyArray<ChangeNoticeRow> {
  const first = messages[0];
  if (notices.length === 0 || first === undefined) return NO_CHANGE_NOTICES;
  const mentioned = conversationChanges(messages, hqAddress, left, byNumber);
  // A delivered repair notice is already the conversation's record of that build failing.
  const toldFailures = new Set(
    messages.flatMap(({ mateMessage }) =>
      mateMessage?.kind === "notice" &&
      "failed" in mateMessage.about &&
      mateMessage.about.failed.includes("preview-build") &&
      mateMessage.about.buildId !== undefined
        ? [mateMessage.about.buildId]
        : [],
    ),
  );
  const placed = notices.filter(
    (row) =>
      mentioned.has(`${row.changeRef.repo}#${row.changeRef.number}`) &&
      row.at >= first.createdAt &&
      (row.phraseKey !== "preview-failed" || !toldFailures.has(row.buildId)),
  );
  return placed.length === 0 ? NO_CHANGE_NOTICES : placed;
}

/** Hold only discussions that can supply comments to this timeline. */
function useConversationDiscussions(requested: ReadonlyArray<ChangeLink>) {
  const account = useAccountDataOptional();
  const orgId = account?.orgId ?? null;
  const data = account?.data;
  const demandDetail = account?.demandDetail;
  // A streamed token can change the message array without changing the discussions it needs.
  const [heldLinks, setHeldLinks] = useState(requested);
  const links = sameValue(heldLinks, requested) ? heldLinks : requested;
  if (links !== heldLinks) setHeldLinks(links);
  useEffect(() => {
    if (demandDetail === undefined || orgId === null) return;
    const releases = links.map((link) => demandDetail(discussionDemand(link)));
    return () => {
      for (const release of releases) release();
    };
  }, [demandDetail, links, orgId]);
  const comments = useMemo(
    () =>
      Atom.make((get) => {
        const byChange = new Map<string, ReadonlyArray<HqChangeComment>>();
        if (data === undefined || orgId === null) return byChange;
        for (const link of links) {
          const discussion = get(data.project(changeDiscussion, { orgId, link }));
          if (discussion.kind === "read")
            byChange.set(`${link.repo}#${link.number}`, discussion.comments);
        }
        return byChange;
      }),
    [data, links, orgId],
  );
  return useAtomValue(comments);
}

export function useZeropsConversationChangeNotices(
  environmentId: string | null | undefined,
  messages: ReadonlyArray<SaidMessage>,
  entries: ReadonlyArray<ZeropsTimelineEntry>,
): ReadonlyArray<ChangeNoticeRow> {
  const mate = useMateOfEnvironment(environmentId);
  const groupId = mate === undefined ? undefined : readZeropsMembership(mate.project).groupId;
  const appIds = useMemo(() => (groupId === undefined ? NO_APPS : [groupId]), [groupId]);
  const changes = useHqAppDetails(appIds)[groupId ?? ""]?.changes;
  const environments = useAppsEnvironments(appIds)[groupId ?? ""]?.environments;
  const projectId = mate?.project.id;
  const readerId = useZeropsSession().user?.id;
  const hqAddress = useHqAddress();
  const left = useMemo(() => changesLeftIn(entries), [entries]);
  const byNumber = useMemo(() => mateChangesByNumber(changes, projectId), [changes, projectId]);
  const discussions = useMemo(() => {
    if (projectId === undefined || readerId === undefined || messages.length === 0) return [];
    const mentioned = conversationChanges(messages, hqAddress, left, byNumber);
    return (changes ?? []).flatMap(({ appId, repo, number, comments, mateProjectId }) =>
      mateProjectId === projectId &&
      repo !== RECIPE_REPO &&
      comments > 0 &&
      mentioned.has(`${repo}#${number}`)
        ? [{ appId, repo, number }]
        : [],
    );
  }, [byNumber, changes, hqAddress, left, messages, projectId, readerId]);
  const comments = useConversationDiscussions(discussions);
  const notices = useMemo(
    () =>
      projectId === undefined || readerId === undefined
        ? NO_CHANGE_NOTICES
        : changeNoticeRows(
            changes,
            projectId,
            readerId,
            ({ repo, number }) => comments.get(`${repo}#${number}`),
            environments,
          ),
    [changes, comments, environments, projectId, readerId],
  );
  return useMemo(
    () => conversationChangeNotices(notices, messages, hqAddress, left, byNumber),
    [notices, messages, hqAddress, left, byNumber],
  );
}

const NO_ENDS: ReadonlyArray<ReleaseEndedEvent> = [];

/** The application `projectId` is in, as the listing tags it; none until it names one. */
export function useAppOfProject(projectId: string | undefined): string | undefined {
  const rows = useHeldZeropsDetailCandidates();
  const row =
    projectId === undefined ? undefined : rows.find((each) => each.project.id === projectId);
  return row === undefined ? undefined : (readZeropsMembership(row.project).groupId ?? undefined);
}

/**
 * How the application's production releases ended, oldest first (`releaseEndedEvents`): read from
 * its flow's releases and production's jobs as HQ lists them, so a reload says the same. The same
 * events while nothing of them changed, so a timeline keyed on them keeps its rows.
 */
export function useAppReleaseEnded(groupId: string | undefined): ReadonlyArray<ReleaseEndedEvent> {
  const appIds = useMemo(() => (groupId === undefined ? NO_APPS : [groupId]), [groupId]);
  const flow = useCompactProjectFlows(appIds).flows.get(groupId ?? "");
  const production = useAppsEnvironments(appIds)[groupId ?? ""]?.environments?.find(
    (environment) => environment.tier === "production",
  );
  const events = useMemo(() => {
    if (flow === undefined || !flow.releasesKnown) return NO_ENDS;
    const reads = { environmentInputs: flow.environmentInputs, stalled: flow.release.stalled };
    return releaseEndedEvents({
      releases: flow.releases,
      failureOf: (release) => releaseFailure(release, reads),
      creations: releaseCreationsFailed(production?.jobs ?? []),
      jobs: production?.jobs,
      rollout: production?.release,
    });
  }, [flow, production]);
  // The flow is read again with every fact that moves under it: the events it comes to are kept
  // while they say the same.
  const [held, setHeld] = useState(events);
  if (held !== events && JSON.stringify(held) !== JSON.stringify(events)) setHeld(events);
  return held;
}

/** How the releases of the application of the Mate that lives in `environmentId` ended. */
export function useZeropsReleaseEnded(
  environmentId: string | null | undefined,
): ReadonlyArray<ReleaseEndedEvent> {
  const mate = useMateOfEnvironment(environmentId);
  const groupId = mate === undefined ? undefined : readZeropsMembership(mate.project).groupId;
  return useAppReleaseEnded(groupId ?? undefined);
}

/**
 * The releases a conversation places: those that carried a change its Mate made or its loaded
 * messages link to (as each release recorded what it put live), and those made after one of its
 * production asks —
 * each one from the ask up to the first that did not fail — that ended after its first loaded
 * message. A Mate's other conversations stay free of releases that were never theirs.
 */
export function conversationReleases(input: {
  readonly events: ReadonlyArray<ReleaseEndedEvent>;
  /** The application's releases, newest first, with the changes each recorded. */
  readonly releases: ReadonlyArray<{
    readonly tag: string;
    readonly taggedAt: string;
    readonly history?: Pick<ReleaseHistory, "changes" | "removed"> | undefined;
  }>;
  readonly messages: ReadonlyArray<SaidMessage>;
  readonly hqAddress: string | undefined;
  /** When each production ask of the conversation was raised. */
  readonly asks: ReadonlyArray<string>;
  /** The changes the conversation's own Mate made, as `repo#number`: a release of its work is its. */
  readonly mine?: ReadonlySet<string> | undefined;
}): ReadonlyArray<ReleaseEndedEvent> {
  const { events, releases, messages, hqAddress } = input;
  const first = messages[0];
  if (events.length === 0 || first === undefined) return NO_ENDS;
  const mentioned = new Set(
    hqAddress === undefined
      ? []
      : messages.flatMap((message) => mentionsOf(message, hqAddress).changes),
  );
  const isOurs = ({ repo, number }: { readonly repo: string; readonly number: number }) => {
    const key = `${repo}#${number}`;
    return mentioned.has(key) || input.mine?.has(key) === true;
  };
  const byTag = new Map(releases.map((release) => [release.tag, release.history]));
  const failed = new Set(
    events.flatMap((event) => (event.outcome === "failed" ? [event.tag] : [])),
  );
  // The release the Mate asked for here is answered here, however it ended: its first release made
  // after the ask, or each one up to the first that didn't fail.
  const asked = new Set<string>();
  const oldestFirst = releases.toReversed();
  for (const askedAt of input.asks) {
    for (const release of oldestFirst) {
      if (!(Date.parse(release.taggedAt) > Date.parse(askedAt))) continue;
      asked.add(release.tag);
      if (!failed.has(release.tag)) break;
    }
  }
  const placed = events.flatMap((event) => {
    if (event.endedAt < first.createdAt) return [];
    const history = byTag.get(event.tag);
    const carried = history?.changes.filter(isOurs) ?? [];
    if (event.outcome === "live" && event.rollbackOf === undefined && carried.length > 0) {
      return carried.map(({ repo, number, title }) => ({
        ...event,
        key: `${event.key}:${repo}#${number}`,
        changeTitle: title,
      }));
    }
    return asked.has(event.tag) || carried.length > 0 || history?.removed?.some(isOurs) === true
      ? [event]
      : [];
  });
  return placed.length === 0 ? NO_ENDS : placed;
}

export function useZeropsConversationReleases(
  environmentId: string | null | undefined,
  events: ReadonlyArray<ReleaseEndedEvent>,
  messages: ReadonlyArray<SaidMessage>,
  asks: ReadonlyArray<string>,
): ReadonlyArray<ReleaseEndedEvent> {
  const hqAddress = useHqAddress();
  const mate = useMateOfEnvironment(environmentId);
  const groupId = mate === undefined ? undefined : readZeropsMembership(mate.project).groupId;
  const appIds = useMemo(
    () => (groupId === undefined || groupId === null ? NO_APPS : [groupId]),
    [groupId],
  );
  const flow = useCompactProjectFlows(appIds).flows.get(groupId ?? "");
  const releases = flow?.releases;
  // What the Mate itself made: a release that carried it is told in its conversation, whether or
  // not a message of it links the change.
  const mateProjectId = mate?.project.id;
  const merged = flow?.merged;
  const mine = useMemo(() => {
    const made = new Set<string>();
    // Until the flow is read nothing is known to be the Mate's, and no release is placed for it.
    if (merged === undefined) return made;
    for (const change of merged) {
      if (change.mateProjectId === mateProjectId) {
        made.add(`${change.repository}#${String(change.number)}`);
      }
    }
    return made;
  }, [mateProjectId, merged]);
  return useMemo(
    () =>
      releases === undefined
        ? NO_ENDS
        : conversationReleases({ events, releases, messages, hqAddress, asks, mine }),
    [asks, events, hqAddress, messages, mine, releases],
  );
}
