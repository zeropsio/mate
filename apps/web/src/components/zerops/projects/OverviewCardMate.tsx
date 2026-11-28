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
import {
  mateArrivingUntil,
  matePoseOf,
  mateWaitsOnOwner,
  READY_TO_MERGE,
  readZeropsMembership,
  REVIEW_LABEL,
  standingPressLabel,
  standingWaits,
  type FlowPullRequest,
} from "@t3tools/client-runtime/zerops";
import { asksPerson } from "@t3tools/shared/threadStatus";
import type { MatePart } from "@t3tools/client-runtime/zerops/mateParts";
import { mateOwnerRecords } from "@t3tools/client-runtime/zerops/mateAccess";
import { candidateContainerRuns } from "@t3tools/client-runtime/zerops/candidates";
import type { CandidateRow } from "@t3tools/client-runtime/zerops/projections";
import { mateHasNoContainer } from "@t3tools/client-runtime/zerops/candidates";
import { mateStopStanding } from "@t3tools/client-runtime/zerops/mateState";
import {
  mateAdmissionSummary,
  mateDeletionOfProject,
  mateGoing,
  projectMoveOf,
  mateRestartOf,
  mateProjectChangeOf,
  mateHandOverOf,
  type AgentAdmissionAttention,
  type MateComing,
} from "@t3tools/client-runtime/data";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { CircleAlertIcon, GitPullRequestIcon } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "~/zerops/ZeropsAccountData";

import { useComposerDraftStore } from "~/composerDraftStore";
import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { formatShortTimestamp, formatUpcomingTimestamp } from "~/timestampFormat";
import { mateReviewCount, mateReviewWaits, type ZeropsAgentActivity } from "~/zerops/agentActivity";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { mateFace } from "~/zerops/mateFace.logic";
import { useOpenReview } from "~/zerops/review";
import { useAskMate } from "~/zerops/useAskMate";
import { useChangeStandingOf } from "~/zerops/useChangeStandingOf";
import { useMateFaceWatch, useMateRestartSaid } from "~/zerops/useMateMoments";
import {
  useMateAwayNow,
  useMateLinkedInHq,
  useMateOverviewInHq,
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
  mateBornLine,
  mateBornLineText,
  mateComingRowView,
  mateDeletingView,
  mateOwnerView,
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
import { CardMateSlot, CardMateWrite } from "./overviewSlots";
import { Button } from "../../ui/button";
import { PlaceDoors } from "../place/PlaceDoors";
import { changesReadyLine, MateCard } from "../system/MateCard";
import { changeReviewable, rowStanding } from "../system/ChangeRow.logic";
import { MateRow, MateRowTime } from "../system/MateRow";
import { cardMateReading, cardSecondWords, type CardMateReading } from "./projectCard.logic";
import { OverviewStandingRows } from "./OverviewStandingRows";
import { overviewStandingRows } from "./projectsPageRows";

const NO_ADMISSION = Atom.make<AgentAdmissionAttention | null>(null);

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
  onVault,
}: {
  readonly candidate: CandidateRow;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId | undefined;
  readonly groupId: string | undefined;
  /** Its project's flow, whose changes say whether its own waits on the viewer's review. */
  readonly flow: import("~/zerops/projectFlows").ZeropsProjectFlow | undefined;
  /** Its open change that asks for review (`changeShowsReview`). */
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
  /** Opens the page's vault drawer on this Mate's own values: its card's Vault door. */
  readonly onVault?: (() => void) | undefined;
}) {
  const projectId = candidate.project.id;
  // What its row in the menu reads (`useProjectMateActivity`): HQ's word, or its socket's.
  const activity: ZeropsAgentActivity | undefined = useProjectMateActivity(projectId);
  const people = useHqProjectPerson(projectId);
  const mine = people?.waitsOnViewer === true;
  const linkedInHq = useMateLinkedInHq(projectId);
  const overviewInHq = useMateOverviewInHq(projectId);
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
  const standingRows = card
    ? []
    : overviewStandingRows(flow?.changeStandings, projectId, {
        mateName: name,
        ownerName: people?.owner?.called,
        userId: viewer,
        person,
        clock: (at) => formatShortTimestamp(at, timestampFormat),
      });
  const deletion = mateDeletionOfProject(candidate.project);
  const deleting = mateGoing(deletion);
  const pose = matePoseOf(candidate, nowMs, deleting ? "deleting" : "up");
  // Whose press its change waits for where its application limits who merges (`changeStanding`):
  // one the viewer already asked for waits on the people who merge, not on them.
  const standingOf = useChangeStandingOf({ appId: card ? groupId : undefined });
  const standingHere = (pull: FlowPullRequest) => standingOf(groupId, pull);
  const stands = change === undefined ? undefined : standingHere(change);
  // Said, and pressed, only of a change nothing stops: one that conflicts waits on its Mate.
  const press = change === undefined ? undefined : rowStanding(change, stands);
  const says =
    change === undefined || stands === undefined || !changeReviewable(change)
      ? undefined
      : (stands.comment ?? (stands.word === READY_TO_MERGE ? undefined : stands.word));
  const reviewWaits = card
    ? mateReviewWaits(flow, projectId, standingHere)
    : standingRows.some((row) => row.tone === "asks");
  // How many of its changes wait so: an automated Mate holds one per task, several at once.
  const inReview = card
    ? mateReviewCount(flow, projectId, standingHere)
    : standingRows.filter((row) => row.tone === "asks").length;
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
  // Whose seat it is, and whether anybody has signed its agent in, read off its own records as its
  // row reads them (`mateOwnerView`): to the person who added it, that it waits on them.
  const owner = zeropsMateOwnerOf(people?.owner, viewer);
  const tags = readZeropsMembership(candidate.project);
  const signers = people?.everSignedIn;
  const records = mateOwnerRecords(candidate.project, people?.owned);
  // Whether it can run, as its row and its composer say it (`mateAdmissionSummary`).
  const orgId = useAccountOrgId();
  const admission = useProjection(
    mateAdmissionSummary,
    orgId === null
      ? null
      : { orgId, projectId: candidate.project.id, viewerSubject: viewer, mateName: name },
    NO_ADMISSION,
  );
  const seated = mateOwnerView({
    owner,
    records,
    admission,
    asked: view.ask !== undefined,
    hqSigners:
      signers === undefined ? undefined : Object.keys(signers).length > 0 ? "some" : "none",
    overview: overviewInHq,
    ownerUserId: people?.owner?.userId,
    standUpBy: tags.standUp?.by,
    madeBy: tags.madeBy,
    viewer,
    linked: candidate.group === "connected",
  });
  // A Mate with no container read has nothing to sign in, and says nothing of it.
  const containerless = candidate.service === undefined;
  const signIn =
    outsideHq || deleting || view.coming !== undefined || containerless
      ? undefined
      : seated.signInLine;
  // "Nothing asked yet" waits until the sign-in line is an answer: its HQ facts and viewer read,
  // and the services that decide its container (the projection's `presence`).
  const answered = conversationsRead && seated.settled && candidate.presence !== "unknown";
  // What its face's corner wears, as its row's does: nobody's on the viewer's own Mate.
  const badge =
    outsideHq || (containerless && seated.seat.kind === "nobody")
      ? null
      : ownerBadge(seated.seat, owner?.isViewer === true);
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
    signIn:
      signIn === undefined ? undefined : { text: signIn, waitsOnViewer: seated.waitsOnViewer },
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
  const automated = mateAutomation(candidate.project.hq?.mate, automatedKey, inReview);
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
    asks,
    change:
      change === undefined
        ? undefined
        : {
            title: change.title,
            mine: people?.waitsOnViewer !== false && !standingWaits(press),
            ...(inReview > 1 ? { count: inReview } : {}),
            ...(says === undefined ? {} : { says }),
          },
    automated,
  });
  // Its time: a free automated Mate's, when its last task ended (`mateRowTime`).
  const time = mateRowTime({ slot: view.slot, at: activity?.at, automated });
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
          review: mine ? change : undefined,
          standing: stands,
          reviews: inReview,
          read: answered,
          line:
            crewLine ??
            cardSecondWords({
              second,
              reply: view.reply,
              askLine,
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
  // different looking merge request"). Lifted for the viewer's
  // review, its button carries it — one Review on a card, never two — and its time's place stays
  // empty. While its line says something else, a step on its way, the Review keeps the time's
  // place: a change never goes without its button.
  const review =
    quiet || change === undefined || groupId === undefined || deleting || outsideHq
      ? undefined
      : { mine: people?.waitsOnViewer !== false };
  const marked =
    view.coming === undefined && (second.kind === "change" || reading.lift?.kind === "review");
  const reviewButton =
    review === undefined || reading.lift?.kind === "review" ? null : (
      <Button
        data-zerops-surface="card-mate-review"
        onClick={(event) => {
          openChange(event.currentTarget);
        }}
        size="xs"
        variant={standingWaits(press) ? "ghost" : "secondary"}
      >
        {standingPressLabel(press, REVIEW_LABEL)}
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
        onReview={openChange}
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
    // beside it, and a change of its that waits is a line of state — the page's Changes list has
    // the change and its Review, once on the page. What only it can answer (a plan, a question,
    // a Start) keeps its buttons.
    const answers = reading.lift?.kind === "review" ? null : write;
    const standing = view.coming === undefined && !deleting && !outsideHq;
    return (
      <MateCard
        actions={answers ?? containerActions}
        changes={
          review === undefined || marked
            ? undefined
            : {
                count: Math.max(1, inReview),
                mine: review.mine && !standingWaits(press),
                // To a person who cannot merge it, never theirs to review: ready for their ask,
                // or waiting for the people who merge.
                ...(press === undefined
                  ? {}
                  : { says: press === "to-ask" ? changesReadyLine(Math.max(1, inReview)) : says }),
              }
        }
        doors={
          standing ? (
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
        reading={answers === null ? { ...reading, lift: undefined } : reading}
        time={stamp}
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
        time={
          reading.lift?.kind === "review"
            ? null
            : reviewButton !== null && !marked
              ? reviewButton
              : stamp
        }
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
