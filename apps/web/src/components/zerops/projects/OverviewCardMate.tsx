import { changeWorkKey, shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
/**
 * Whose Mate it is (`MateOwnerMark`), on the corner of a card's 64 px face, ringed in the card's
 * lift; and on a row's 32 px face, 14 px, ringed in the row's ground.
 */
export const OWNER_ON_CARD =
  "top-auto -right-0.75 -bottom-0.75 left-auto size-5.5 text-caption ring-2 ring-muted";
export const OWNER_ON_ROW =
  "top-auto -right-1 -bottom-0.75 left-auto size-3.5 text-4xs ring-2 ring-card";

/** A change on a card's Mate's line: its mark, its title cut, its Review. */
export const MATE_CHANGE =
  "flex min-w-0 items-center gap-1.5 [&>[data-slot=button]]:-my-0.5 [&>[data-slot=button]]:flex-none";

/**
 * A Mate on its project's card, read as its row in the menu reads it: the one face (`mateFace`,
 * from the same facts — up as `mateAwake` says it, its activity, whose it is, its change's review,
 * its life), the same owner's mark (`ownerBadge`), the same line 2 (`mateRowSecond`) and the same
 * right edge — its time, or its change's *Review* in the time's place. What waits on the viewer is
 * lifted with its buttons, answered in place (`CardMateWrite`).
 */
import { useAutomatedKey } from "~/zerops/useAutomationSettings";
import { useMatePreview } from "~/zerops/projectFlows";
import { mateTaskWorkState } from "~/zerops/mateTaskWorkState";
import {
  mateArrivingUntil,
  matePoseOf,
  mateWaitsOnOwner,
  flowStandingLine,
  currentWorkLine,
  type FlowPullRequest,
} from "@t3tools/client-runtime/zerops";
import { asksPerson } from "@t3tools/shared/threadStatus";
import type { MatePart } from "@t3tools/client-runtime/zerops/mateParts";
import { mateSignInLine, mateSignInNeeded } from "@t3tools/client-runtime/zerops/mateSignIn";
import { useMateSignIn } from "~/zerops/useMateSignIn";
import { candidateContainerRuns } from "@t3tools/client-runtime/zerops/candidates";
import type { CandidateRow } from "@t3tools/client-runtime/zerops/projections";
import { mateHasNoContainer } from "@t3tools/client-runtime/zerops/candidates";
import { mateStopStanding } from "@t3tools/client-runtime/zerops/mateState";
import {
  mateDeletionOfProject,
  mateGoing,
  projectMoveOf,
  mateRestartOf,
  mateProjectChangeOf,
  mateHandOverOf,
  type MateComing,
} from "@t3tools/client-runtime/data";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { CircleAlertIcon, GitPullRequestIcon } from "lucide-react";
import { useMemo, type ReactNode } from "react";

import { useComposerDraftStore } from "~/composerDraftStore";
import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { formatShortTimestamp, formatUpcomingTimestamp } from "~/timestampFormat";
import type { ZeropsAgentActivity } from "~/zerops/agentActivity";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { mateFace } from "~/zerops/mateFace.logic";
import { useOpenReview } from "~/zerops/review";
import { useAskMate } from "~/zerops/useAskMate";
import { useMateFaceWatch, useMateRestartSaid } from "~/zerops/useMateMoments";
import {
  useMateAwayNow,
  useMateLinkedInHq,
  useMateOfflineSince,
} from "~/zerops/useMenuMateReadings";
import { useNowMs, useSecondsNowMs } from "~/zerops/useNowMs";
import { usePendingSentAsk } from "~/zerops/sentAsk";
import { useProjectMateActivity } from "~/zerops/useZeropsAgentActivity";
import {
  useHqPersonNames,
  useHqProjectPerson,
  zeropsMateOwnerOf,
} from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { MateAutomatedMark } from "../MateAutomatedMark";
import { MateOwnerMark } from "../MateOwnerMark";
import { MateFace } from "../primitives";
import { useCrewRows } from "../crew/SidebarCrewMinis";
import {
  crewMayTakeLine,
  latestMateMerge,
  mateBornLine,
  mateBornLineText,
  mateComingRowView,
  mateDeletingView,
  mateOwnerSeat,
  mateRowAskLine,
  mateAsker,
  mateRowDraft,
  mateRowReading,
  mateRowSecond,
  mateAutomation,
  mateRowTime,
  ownerBadge,
} from "../SidebarMateRow.logic";
import { MateDeletionWaitingWords } from "../SidebarMateDeletingLine";
import { applicationChangeStandings } from "../SidebarProjectReview.logic";
import { CardMateSlot, CardMateWrite } from "./overviewSlots";
import { Button } from "../../ui/button";
import { PlaceDoors } from "../place/PlaceDoors";
import { MateCard } from "../system/MateCard";
import { MateRow, MateRowTime } from "../system/MateRow";
import { cardMateReading, cardSecondWords, type CardMateReading } from "./projectCard.logic";
import { OverviewStandingRows } from "./OverviewStandingRows";
import { overviewStandingRows } from "./projectsPageRows";

export function OverviewCardMate({
  candidate,
  name,
  tint,
  shape,
  groupId,
  flow,
  change,
  coming,
  parts,
  conversationsRead,
  outsideHq,
  containerLine,
  containerActions,
  onOpen,
  quiet = false,
  card = false,
  wrapLine = false,
  onVault,
}: {
  readonly candidate: CandidateRow;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId | undefined;
  readonly groupId: string | undefined;
  /** Its project's flow, whose changes say whether its own waits on the viewer's review. */
  readonly flow: import("~/zerops/projectFlows").ZeropsProjectFlow | undefined;
  /** The change selected for its project page card. */
  readonly change: FlowPullRequest | undefined;
  /** Still coming up, or never came, as its menu row reads it (`useMateComingOf`). */
  readonly coming?: MateComing | undefined;
  /** Its parts (`mateParts`): chips on its row. */
  readonly parts?: ReadonlyArray<MatePart> | undefined;
  readonly conversationsRead: boolean;
  readonly outsideHq: boolean;
  /** What its container says first, where it says something: coming up, a failed connect. */
  readonly containerLine: ReactNode;
  /** A verb its container needs (Start, Remove). */
  readonly containerActions: ReactNode;
  readonly onOpen: (() => void) | undefined;
  /**
   * Its card's Waiting on you says what it waits on the viewer for: the row is never lifted and
   * carries no verb of its own, only its words and its time.
   */
  readonly quiet?: boolean;
  /**
   * On its project's own page: the same reading as a card in the Mates grid (`MateCard`) — its
   * face at 64 px, and its change's *Review* at the card's foot where the row has it at the
   * change's end.
   */
  readonly card?: boolean;
  /** Settings reads the card's status and failure words whole. */
  readonly wrapLine?: boolean;
  /** Opens the page's vault drawer on this Mate's own values: its card's Vault door. */
  readonly onVault?: (() => void) | undefined;
}) {
  const projectId = candidate.project.id;
  const previews = useMatePreview(groupId, projectId);
  // What its row in the menu reads (`useProjectMateActivity`): HQ's word, or its socket's.
  const activity: ZeropsAgentActivity | undefined = useProjectMateActivity(projectId);
  const people = useHqProjectPerson(projectId);
  const mine = people?.waitsOnViewer === true;
  const linkedInHq = useMateLinkedInHq(projectId);
  // Up as its menu row reads it (`mateAwake`): its container runs, or HQ holds its link open.
  const up = candidateContainerRuns(candidate) || linkedInHq;
  const offlineSince = useMateOfflineSince(projectId, candidate.key);
  const awayNowMs = useMateAwayNow(offlineSince);
  const nowMs = useNowMs();
  // How its deletion stands, as its menu row reads it (`mateDeletionOf`).
  const session = useZeropsSessionOptional();
  const viewer = session?.user?.id;
  const person = useHqPersonNames(session?.activeOrganization?.id);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const reader = {
    mateName: name,
    ownerName: people?.owner?.called,
    userId: viewer,
    person,
    clock: (at: string) => formatShortTimestamp(at, timestampFormat),
  };
  // Its project's code changes, as its menu row reads them (`applicationChangeStandings`).
  const changes = applicationChangeStandings(flow?.changeStandings);
  const standingRows = overviewStandingRows(changes, projectId, reader);
  const asksForWork = useAtomValue(
    shownHqNavigationAtom,
    (read) => read.structure?.apps.find((app) => app.id === candidate.project.hq?.appId)?.asks,
  );
  const standing = quiet
    ? undefined
    : currentWorkLine(candidate.project.hq?.mate, changes ?? [], asksForWork);
  const changePerson = standing?.key === "waits-for-person" ? person(standing.userId) : undefined;
  const deletion = mateDeletionOfProject(candidate.project);
  const deleting = mateGoing(deletion);
  const pose = matePoseOf(candidate, nowMs, deleting ? "deleting" : "up");
  const row = change === undefined ? undefined : flowStandingLine(change, reader, { previews });
  const says = row?.words;
  const inReview =
    changes?.filter(
      (row) =>
        row.mateProjectId === projectId &&
        asksForWork !== undefined &&
        Object.hasOwn(asksForWork, changeWorkKey(row.repo, row.number)),
    ).length ?? 0;
  const reviewWaits = inReview > 0;
  const restartSaid = useMateRestartSaid(candidate.key);
  const watch = useMateFaceWatch({
    environmentId: candidate.environmentId ?? null,
    projectId,
    arriving: mateArrivingUntil(candidate) !== undefined,
    connected: candidate.group === "connected",
  });
  const face = mateFace({
    connected: up,
    activity,
    reviewWaits,
    mine,
    pose,
    restarting: watch.restarting,
    watched: watch.watched,
    free: mateAutomation(candidate.project.hq?.mate)?.task === null,
  });
  const read = mateRowReading({
    name,
    connected: up,
    offlineSince,
    nowMs: awayNowMs,
    timestampFormat,
    activity,
    reviewWaits,
    mine,
    pose,
    updating: watch.updating,
    free: mateAutomation(candidate.project.hq?.mate)?.task === null,
  });
  // Going, or still coming up, as its row says it: no time, and its own line.
  const view = deleting
    ? mateDeletingView(read)
    : coming !== undefined
      ? mateComingRowView(read, coming)
      : read;
  const owner = zeropsMateOwnerOf(people?.owner, viewer);
  const signInStanding = useMateSignIn(candidate.project.id);
  const seat = mateOwnerSeat(owner, people?.owned);
  const waitingForSignIn = mateSignInNeeded(signInStanding);
  const waitsOnViewer =
    waitingForSignIn && signInStanding.waitsOnViewer && candidate.group === "connected";
  const signInLine = mateSignInLine(signInStanding, view.ask !== undefined);
  // A Mate with no container read has nothing to sign in, and says nothing of it.
  const containerless = candidate.service === undefined;
  const signIn =
    outsideHq || deleting || view.coming !== undefined || containerless ? undefined : signInLine;
  // "Nothing asked yet" waits until the sign-in line is an answer: its HQ facts and viewer read,
  // and the services that decide its container (the projection's `presence`).
  const answered =
    conversationsRead && signInStanding.kind !== "unknown" && candidate.presence !== "unknown";
  // What its face's corner wears, as its row's does: nobody's on the viewer's own Mate.
  const badge =
    outsideHq || (containerless && seat.kind === "nobody")
      ? null
      : ownerBadge(seat, owner?.isViewer === true);
  // What waits in its composer, and what this browser just sent it, as its menu row reads them
  // (`mateRowDraft`, `mateRowSentAsk`): a card led with its last words where its row led with
  // the draft.
  const draft = useComposerDraftStore((state) =>
    mateRowDraft(state, {
      environmentId: candidate.environmentId,
      threadId: activity?.threadId,
      threadKey: activity?.threadKey,
    }),
  );
  const sentAsk = usePendingSentAsk(candidate.environmentId);
  // Its line 2 as the menu's row says it (`mateRowSecond`): the same words in both places.
  const askLine = mateRowAskLine({
    view,
    signIn: signIn === undefined ? undefined : { text: signIn, waitsOnViewer: waitsOnViewer },
    draft,
    sent:
      sentAsk !== undefined && (activity === undefined || activity.threadId === sentAsk.threadId)
        ? sentAsk.text
        : undefined,
    deleting,
    read: answered,
    asker: mateAsker(owner),
  });
  // What is read of the organization's key: an automated Mate at rest may wait for it.
  const automatedKey = useAutomatedKey();
  const hq = candidate.project.hq;
  const linkedStanding = mateTaskWorkState(hq?.mate?.work);
  const automated = mateAutomation(hq?.mate, automatedKey, inReview, linkedStanding);
  const asks = activity !== undefined && asksPerson(activity.kind);
  const second = mateRowSecond({
    view,
    askLine,
    deletion,
    move: { standing: projectMoveOf(candidate.project), name: candidate.project.name },
    restart: mateRestartOf(candidate.project),
    projectChange: mateProjectChangeOf(candidate.project.hq?.operation),
    handOver: mateHandOverOf(candidate.project),
    restarting: restartSaid,
    stop: mateStopStanding(candidate),
    outsideHq,
    noContainer: mateHasNoContainer(candidate),
    mine: people?.waitsOnViewer,
    // A colleague's Mate waiting on its person says whom it waits on, never their question.
    waitsOn: mateWaitsOnOwner({
      waitsOnViewer: people?.waitsOnViewer,
      owner,
      kind: activity?.kind,
    }),
    startQuestion: activity?.asksFor === "start",
    asks,
    change: standing,
    landed: latestMateMerge(flow?.merged, projectId),
    activityAt: activity?.at,
    automated,
  });
  // Its time: a free automated Mate's, when its last task ended (`mateRowTime`).
  const time = mateRowTime({ view, at: activity?.at, automated });
  // What its crew needs of the viewer takes its line as it takes its menu row's, in the same ink
  // (`crewMayTakeLine`): where the Mate asks the viewer nothing itself and says nothing more urgent.
  const crewMates = useMemo(() => [{ projectId, mine, read: undefined }], [projectId, mine]);
  const crewNeed = useCrewRows(crewMates).get(projectId)?.need;
  const crewLine =
    crewNeed !== undefined && !(asks && mine) && crewMayTakeLine(second, view)
      ? { text: crewNeed.words, tone: "ink" as const }
      : undefined;
  // A Mate still coming up, or that never came, says only that: nothing of it is lifted.
  const said =
    view.coming !== undefined
      ? ({ text: undefined, tone: "muted", lift: undefined } satisfies CardMateReading)
      : cardMateReading({
          view,
          status: activity?.kind,
          mine,
          read: answered,
          line:
            crewLine ??
            cardSecondWords({
              second,
              reply: view.reply,
              askLine,
              changePerson,
              pausedUntil: (at) => formatUpcomingTimestamp(at, timestampFormat),
            }),
        });
  const reading: CardMateReading = quiet ? { ...said, lift: undefined } : said;
  const askMate = useAskMate();
  const askToFix = useAskMateToFix();
  const openReview = useOpenReview();
  const openChange = (from: HTMLElement) => {
    if (groupId === undefined || change === undefined) return;
    openReview(
      { kind: "change", groupId, repository: change.repository, number: change.number },
      { from },
    );
  };
  // Its change's *Review* at the change's end, as its row has it (the owner, 2026-10-11: one word
  // in the time's place was "incredibly poor indication of a new merge request"): a white button,
  // the same whoever's Mate made it (2026-10-12: "I still don't understand why rosa has a
  // different looking merge request"). While its line says something else, a step on its way, the
  // Review keeps the time's place: a change never goes without its button.
  const review =
    quiet || row === undefined || groupId === undefined || deleting || outsideHq ? undefined : row;
  const marked = view.coming === undefined && second.kind === "change";
  const reviewButton =
    review?.button === undefined ? null : (
      <Button
        data-zerops-surface="card-mate-review"
        onClick={(event) => {
          openChange(event.currentTarget);
        }}
        size="xs"
        variant={review.tone === "asks" ? "secondary" : "ghost"}
      >
        {review.button}
      </Button>
    );
  const write =
    reading.lift === undefined ? null : (
      <CardMateWrite
        environmentId={candidate.group === "connected" ? candidate.environmentId : undefined}
        lift={reading.lift}
        name={name}
        onAsk={(text) => {
          askMate(projectId, text);
        }}
        onFix={() => {
          askToFix(projectId, {
            what: `${name}'s last run stopped on an error`,
            error: activity?.errorLine,
            ask: "Find out why, fix it, and carry on.",
          });
        }}
        onOpen={() => onOpen?.()}
        threadId={activity?.threadId}
      />
    );
  const faceDrawn = (
    <>
      <MateFace
        cues={face.cues}
        greets
        known={face.known}
        restarting={face.restarting}
        shape={shape}
        size={card ? 64 : 32}
        state={view.face}
        tint={tint}
      />
      {badge === null ? null : (
        <MateOwnerMark className={card ? OWNER_ON_CARD : OWNER_ON_ROW} seat={badge} />
      )}
    </>
  );
  const line =
    // Coming up, in its menu row's words first: one state, one word on every surface.
    view.coming !== undefined ? (
      <CardComingLine coming={view.coming} />
    ) : (
      (containerLine ??
      (second.kind === "deleting" && second.waitsOn !== undefined ? (
        // Someone else's stopped deletion names whom it waits for; only this line reads names.
        <MateDeletionWaitingWords userId={second.waitsOn} />
      ) : marked && card ? (
        // A card's line wraps: the change's mark before its title.
        <span data-zerops-surface="card-mate-change">
          <GitPullRequestIcon
            aria-hidden="true"
            className="relative top-0.5 me-1 inline-block size-3.5"
          />
          {reading.text}
        </span>
      ) : marked ? (
        // A change on a card's Mate: its mark, its title, and its Review at its end, on the
        // line's own 20 px (the Review stands in it, a little over its edges).
        <span className={MATE_CHANGE} data-zerops-surface="card-mate-change">
          <GitPullRequestIcon aria-hidden="true" className="size-3.5 flex-none" />
          <span className="min-w-0 flex-1 truncate">{reading.text}</span>
          {reviewButton}
        </span>
      ) : undefined))
    );
  const mark = candidate.project.hq?.mate?.automated === true ? <MateAutomatedMark /> : undefined;
  const stamp = (
    <MateRowTime dot={view.dot}>
      <CardMateSlot at={time.at} slot={time.slot} />
    </MateRowTime>
  );
  if (card) {
    // On its project's page (`MateCard`): its previews are behind its Sites door, its vault is
    // beside it, and a change of its that waits is words of state — the Board has the change and
    // its Review. What it asks is answered in its conversation and on the Board, so the card
    // lifts nothing; only a verb its container needs (Start) stands on it.
    const doorsAvailable = view.coming === undefined && !deleting && !outsideHq;
    return (
      <MateCard
        actions={containerActions}
        changes={
          !doorsAvailable || marked || review === undefined
            ? undefined
            : {
                count: Math.max(1, inReview),
                mine: review.tone === "asks",
                ...(says === undefined ? {} : { says }),
              }
        }
        doors={
          doorsAvailable ? (
            <PlaceDoors
              look="card"
              name={name}
              sites={
                groupId === undefined || parts === undefined || parts.length === 0
                  ? undefined
                  : { groupId, mateProjectId: projectId }
              }
              vault={onVault === undefined ? undefined : { onOpen: onVault }}
            />
          ) : undefined
        }
        face={faceDrawn}
        line={line}
        mark={mark}
        name={name}
        onOpen={onOpen}
        person={person}
        reading={{ ...reading, lift: undefined }}
        standing={containerLine == null && second.kind === "change" ? second.standing : undefined}
        time={stamp}
        wrapLine={
          wrapLine &&
          (containerLine != null || second.kind !== "reply" || reading.tone === "failed")
        }
      />
    );
  }
  return (
    <>
      <MateRow
        actions={write ?? containerActions}
        face={faceDrawn}
        line={line}
        mark={mark}
        name={name}
        onOpen={onOpen}
        parts={parts}
        reading={reading}
        time={reviewButton !== null && !marked ? reviewButton : stamp}
      />
      {groupId === undefined || quiet || deleting || outsideHq ? null : (
        <OverviewStandingRows groupId={groupId} rows={standingRows} />
      )}
    </>
  );
}

/** Its coming up in its menu row's words (`mateBornLine`), the attention's amber where it stopped. */
function CardComingLine({ coming }: { readonly coming: MateComing }) {
  const line = mateBornLine(coming);
  const nowMs = useSecondsNowMs(line.since !== undefined);
  return (
    <span
      className={cn(line.tone === "attention" && "text-status-attention-text")}
      data-zerops-surface="card-mate-coming-line"
    >
      {line.tone === "attention" ? (
        <CircleAlertIcon aria-hidden="true" className="mr-1 inline size-3" />
      ) : null}
      {mateBornLineText(line, nowMs)}
    </span>
  );
}
