/**
 * The owner of a Mate's face and line ("Mate face and line", `ownerMap.ts`): the hooks that read
 * its inputs — its row (`mateRow`), this tab's activity of it, its drafts, a Stop pressed here and
 * the clock — and answer through the one rule (`mateFaceLine.logic.ts`). Every surface that draws a
 * Mate's face or the line under its name asks here and derives neither again.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  mateDeletionOfProject,
  mateHandOverOf,
  mateProjectChangeOf,
  mateRestartOf,
  projectMoveOf,
  type MateComing,
  type ZeropsAgentActivity,
} from "@t3tools/client-runtime/data";
import { MATE_STOP_WORDS, mateStatusOf } from "@t3tools/client-runtime/data/mateStatus";
import { mateArrivingUntil, type MateLineStanding } from "@t3tools/client-runtime/zerops";
import { mateSignInAttention, mateSignInLine } from "@t3tools/client-runtime/zerops/mateSignIn";
import { mateState } from "@t3tools/client-runtime/data/mateState";
import type { CandidateRow } from "@t3tools/client-runtime/zerops/projections";
import { asksPerson } from "@t3tools/shared/threadStatus";
import { useCallback, useMemo } from "react";

import { useComposerDraftStore } from "~/composerDraftStore";
import { useHeldSendsByDraft } from "~/composerHeldSends";
import { useChangedSinceShown } from "~/hooks/useChangedSinceShown";
import { useStopPress, useStopPressStore } from "~/zerops/conversationStop";
import { mateActivityAtom } from "~/zerops/mateActivityAtoms";
import { mateFaceCues } from "~/zerops/mateFace.logic";
import { hqPlacementKnownAtom } from "~/zerops/platformProjects";
import { usePendingSentAsk } from "~/zerops/sentAsk";
import { useAutomatedKey } from "~/zerops/useAutomationSettings";
import { useMateAwaySaid, useMateFaceWatch } from "~/zerops/useMateMoments";
import { mateHasNoContainer } from "@t3tools/client-runtime/zerops/candidates";
import { useMateRow } from "~/zerops/useMateRow";
import { useMateRows } from "~/zerops/useMateRows";
import { useMateSignIn } from "~/zerops/useMateSignIn";
import { mateAwaySettling } from "~/zerops/lastKnownMate.logic";
import {
  useMateAwayNow,
  useMateHqOfflineSince,
  useMateOfflineSince,
} from "~/zerops/useMenuMateReadings";
import { useNowMs } from "~/zerops/useNowMs";
import { useHqProjectPerson, type ZeropsMateOwner } from "~/zerops/useZeropsMateOwners";

import { useAgentLimitClock } from "../chat/agentUsageLimit";
import { useCrewRows } from "./crew/SidebarCrewMinis";
import {
  askedMateWord,
  mateFaceView,
  mateLineOf,
  type MateFaceAsk,
  type MateFaceView,
} from "./mateFaceLine.logic";
import {
  mateAsker,
  mateAutomation,
  mateOwnerSeat,
  mateProjectChangeLine,
  mateRowAskLine,
  mateRowDraft,
  mateRowDraftQuote,
  mateRowHeldLines,
  mateRowTime,
  ownerBadge,
  type MateDraftOf,
} from "./SidebarMateRow.logic";

/**
 * The faces of many Mates — a folded group's cluster, the rail, the jump box — each the face its
 * own row wears: its row and a Stop pressed here read here, at the clock's minute.
 */
export function useMateFaceViews(): (ask: MateFaceAsk) => MateFaceView {
  const rows = useMateRows();
  const presses = useStopPressStore((state) => state.presses);
  const nowMs = useNowMs();
  return useCallback(
    (ask) =>
      mateFaceView({
        row: rows[ask.candidate.project.id] ?? NO_MATE_ROW_FACTS,
        activity: ask.activity,
        stopPress:
          ask.activity?.threadKey === undefined ? null : (presses[ask.activity.threadKey] ?? null),
        candidate: ask.candidate,
        nowMs,
        coming: ask.coming,
        reviewWaits: ask.reviewWaits,
        crew: ask.crew,
      }),
    [nowMs, presses, rows],
  );
}

/** A Mate HQ has not placed for the reader yet: not up, nothing waits on the reader. */
const NO_MATE_ROW_FACTS = { up: false, deleting: false, actsForViewer: false } as const;

/**
 * One Mate's face and line, as its menu row, its group's row while it leads, its Chief's line and
 * its Overview card draw them — its face, its line, its slot, whose it is — so no two of them say
 * two different things of one Mate.
 */
export function useMateFaceLine<T extends CandidateRow>({
  candidate,
  activity,
  coming,
  conversationsRead,
  owner,
  reviewWaits,
  change,
  signInAsked,
  draftWords = false,
}: {
  readonly candidate: T;
  readonly activity: ZeropsAgentActivity | undefined;
  readonly coming: MateComing | undefined;
  readonly conversationsRead: boolean;
  readonly owner: ZeropsMateOwner | undefined;
  readonly reviewWaits: boolean;
  readonly change?: MateLineStanding | undefined;
  /**
   * A box over it already asks the reader to sign it in: its own words stand. Absent, its sign-in
   * standing decides (`mateSignIn`'s `asksViewer`).
   */
  readonly signInAsked?: boolean | undefined;
  /** The surface says its unsent draft's words itself (the card); the row draws them on its own. */
  readonly draftWords?: boolean;
}) {
  // Its row (`mateRow`): its name, where its computer stands in a stop and a start, whether it is
  // on its way off Zerops, and when it last did something.
  const row = useMateRow(candidate.project.id);
  const { name, stop, deleting } = row;
  // Its crews as its menu row's mark reads them (`useCrewRows`, the same facts by the same digest):
  // what of them needs the reader or works joins its face and clock, and their newest words its
  // line (`mateWithCrews`, `mateLineOf`).
  const crew = useCrewRows([
    { projectId: candidate.project.id, mine: row.actsForViewer, name },
  ]).get(candidate.project.id);
  // On its way off Zerops (`mateRow.deleting`) it says so in its last line, shows no Stop or
  // settings mark and does not open, until HQ releases it; a failed deletion says so there, in the
  // words its deletion's standing gives (`mateDeletionOf`). Outside HQ it says so (`mateState`).
  const deletion = mateDeletionOfProject(candidate.project);
  const placedKnown = useAtomValue(hqPlacementKnownAtom);
  const { outsideHq } = mateState({
    candidate,
    link: null,
    level: undefined,
    coming,
    deletionGoing: deleting,
    placementKnown: placedKnown,
    taken: [],
    viewer: null,
  });
  const hqPeople = useHqProjectPerson(candidate.project.id);
  const nowMs = useNowMs();
  const offlineSince = useMateOfflineSince(candidate.project.id, candidate.key, candidate.presence);
  const awayNowMs = useMateAwayNow(offlineSince);
  // As HQ hears it: this tab's own socket to it comes and goes.
  const hqOfflineSince = useMateHqOfflineSince(candidate.project.id, candidate.presence);
  const unheardSince = row.up ? undefined : hqOfflineSince;
  const unheardNowMs = useMateAwayNow(unheardSince);
  const notAnswering = unheardSince !== undefined && !mateAwaySettling(unheardSince, unheardNowMs);
  const stopPress = useStopPress(activity?.threadKey);
  // Its face's watch, and its update restarting it, which its line says.
  const away = useMateAwaySaid(candidate.key);
  const watch = useMateFaceWatch({
    environmentId: candidate.environmentId ?? null,
    projectId: candidate.project.id,
    arriving: mateArrivingUntil(candidate) !== undefined,
    connected: candidate.group === "connected",
  });
  const { view, known } = mateFaceView({
    row,
    activity,
    stopPress,
    candidate,
    nowMs,
    coming,
    reviewWaits,
    name,
    away: { offlineSince, nowMs: awayNowMs },
    updating: watch.updating,
    crew,
  });
  // What its face greets and plays: a restart, a move, an arrival, a turn's end.
  const face = {
    cues: mateFaceCues(activity, watch.restarting, watch.watched),
    restarting: watch.restarting,
  };
  const signInStanding = useMateSignIn(candidate.project.id);
  const seat = mateOwnerSeat(owner, hqPeople?.owned);
  // Its sign-in holds the reader, as its standing says it (`mateSignIn`'s `asksViewer`).
  const waitsOnViewer = signInAsked ?? signInStanding.asksViewer === true;
  const signInLine = mateSignInLine(signInStanding, view.ask !== undefined);
  const admission = mateSignInAttention(signInStanding, name);
  // A Mate with no container the listing has read — none in its project, or its services not
  // read yet — has nothing to sign in, and says nothing of it: no sign-in line, no empty seat.
  const containerless = candidate.service === undefined;
  // The sign-in line stands where nothing else is said of a Mate that is up: to the person who
  // added it, that it waits on them — with the amber dot of what needs them.
  const signIn =
    outsideHq || deleting || view.coming !== undefined || containerless ? undefined : signInLine;
  // "Nothing asked yet" waits until the sign-in line is an answer: its HQ facts and viewer read,
  // and the services that decide its container (the projection's `presence`).
  const answered =
    conversationsRead && signInStanding.kind !== "unknown" && candidate.presence !== "unknown";
  const status = deleting || view.coming !== undefined ? null : mateStatusOf(activity, admission);
  const dot =
    (status?.severity === "attention" &&
    (status.kind === "limit" || (status.kind === "sign-in" ? waitsOnViewer : row.actsForViewer))
      ? "attention"
      : view.dot) ?? (signIn !== undefined && waitsOnViewer ? "attention" : undefined);
  // What its face's corner wears (`ownerBadge`), and whether its face is paler: not the viewer's.
  const badge =
    outsideHq || (containerless && seat.kind === "nobody")
      ? null
      : ownerBadge(seat, owner?.isViewer === true);
  // Paler where its row says it is not the reader's (`mateRow.mine`); unread, it is not judged.
  const notYours = row.mine === false;
  // What the person is about to send it, waiting in its composer, read from this browser whether
  // or not its socket is open (`mateRowDraft`).
  const draftOf = useMemo<MateDraftOf>(
    () => ({
      environmentId: candidate.environmentId,
      threadId: activity?.threadId,
      threadKey: activity?.threadKey,
    }),
    [activity?.threadId, activity?.threadKey, candidate.environmentId],
  );
  // The row is drawn again when a draft starts or ends; its words, a key at a time, are its draft
  // line's own to read (`MateDraftWords`). A surface that says the words reads them here.
  const pressed = useHeldSendsByDraft();
  const drafting = useComposerDraftStore(
    (state) => mateRowDraftQuote(state, draftOf, pressed) !== undefined,
  );
  const draft = useComposerDraftStore((state) =>
    draftWords ? mateRowDraft(state, draftOf, pressed) : undefined,
  );
  // What this browser just sent it, until its conversation says it (`mateRowSentAsk`).
  const sentAsk = usePendingSentAsk(candidate.environmentId);
  // The person's line (`mateRowAskLine`): what they asked, or are about to, or that nothing was.
  const askLine = mateRowAskLine({
    view,
    signIn: signIn === undefined ? undefined : { text: signIn, waitsOnViewer },
    draft,
    drafting: !draftWords && drafting,
    sent:
      sentAsk !== undefined && (activity === undefined || activity.threadId === sentAsk.threadId)
        ? sentAsk.text
        : undefined,
    deleting,
    read: answered,
    asker: mateAsker(owner),
  });
  const asks = activity !== undefined && asksPerson(activity.kind);
  // What is read of the organization's key: an automated Mate at rest may wait for it.
  const automatedKey = useAutomatedKey();
  const hq = candidate.project.hq;
  const automated = mateAutomation(hq?.mate, automatedKey);
  // The one line under the name, its last message (`mateLineOf`).
  const second = mateLineOf({
    view,
    askLine,
    deletion,
    move: { standing: projectMoveOf(candidate.project), name: candidate.project.name },
    restart: row.backBeforeHq ? undefined : mateRestartOf(candidate.project),
    projectChange: row.backBeforeHq
      ? undefined
      : mateProjectChangeLine(mateProjectChangeOf(hq?.operation), nowMs),
    handOver: mateHandOverOf(candidate.project),
    away,
    stop,
    stoppedBy: row.stoppedBy,
    keyRefused: hqPeople?.keyRefused,
    keyWithoutProject: hqPeople?.keyWithoutProject,
    notAnswering,
    outsideHq,
    noContainer: row.noContainer || mateHasNoContainer(candidate),
    movedAway: row.elsewhereSince !== undefined,
    mine: row.mine === undefined ? undefined : row.actsForViewer,
    startQuestion: activity?.asksFor === "start",
    asks,
    change: watch.updating || status?.kind === "limit" ? undefined : change,
    automated,
    // Its crews' words once its own are read, as its face takes its crews (`mateWithCrews`): never
    // first and its own after, nor its own first and theirs once its sign-in is read.
    crewSaid: known ? crew?.said : undefined,
    ownAt: row.ownMoment,
  });
  // Its time slot: when what its line says was said, the Mate's own (`mateRow.ownMoment`) or a
  // crewmate's; a free automated Mate's, when its last task ended (`mateRowTime`).
  const { ownMoment } = row;
  const time = mateRowTime({
    view,
    at:
      second.kind === "crew"
        ? second.at
        : ownMoment === undefined
          ? undefined
          : new Date(ownMoment).toISOString(),
    automated,
    off: second.off,
  });
  const heldLines = mateRowHeldLines({ second, read: answered });
  // A new ask rises into the row's second line as it is set elsewhere; the ask this browser
  // remembered gives way to the one read without a rise, and what it just sent stands where its
  // draft stood.
  const newAsk = useChangedSinceShown(view.ask, known);
  const askChanged = newAsk && sentAsk === undefined;
  return {
    name,
    deletion,
    deleting,
    outsideHq,
    view,
    status,
    dot,
    badge,
    notYours,
    face,
    known,
    askLine,
    draftOf,
    second,
    time,
    heldLines,
    askChanged,
    /** Its conversations and sign-in are read: "Nothing asked yet" is an answer. */
    answered,
    /**
     * It asks the viewer something they can answer, as HQ says it waits on them: never a colleague's
     * Mate waiting on its person, nor one HQ has not said of yet.
     */
    asksViewer: asks && row.actsForViewer,
    /** Its crews' facts (`useCrewRows`): the mark after its name draws them. */
    crew,
  };
}

/** What asked Mate `projectId` is on now (`askedMateWord`). */
export function useAskedMateWord(projectId: string): string | undefined {
  const activity = useAtomValue(mateActivityAtom(projectId));
  const { stop } = useMateRow(projectId);
  const { until } = useAgentLimitClock();
  return askedMateWord(activity, stop === undefined ? undefined : MATE_STOP_WORDS[stop], until);
}
