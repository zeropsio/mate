/**
 * Whose Mate it is (`MateOwnerMark`), on the corner of a card's 64 px face, ringed in the card's
 * lift; and on a row's 32 px face, 14 px, ringed in the row's ground.
 */
export const OWNER_ON_CARD =
  "top-auto -right-0.75 -bottom-0.75 left-auto size-5.5 text-caption ring-2 ring-muted";
export const OWNER_ON_ROW =
  "top-auto -right-1 -bottom-0.75 left-auto size-3.5 text-4xs ring-2 ring-card";

/**
 * A Mate on its project's card, read as its row in the menu reads it: the one face (`mateFace`,
 * from the same facts — up as `mateRow.up` says it, its activity, whose it is, its change's review,
 * its life), the same owner's mark (`ownerBadge`), the same line 2 (`mateRowSecond`) and the same
 * right edge with its time. What waits on the viewer is
 * lifted with its buttons, answered in place (`CardMateWrite`).
 */
import {
  mateRow,
  projectMates,
  type ProjectMate,
} from "@t3tools/client-runtime/data/projections/mate";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useAutomatedKey } from "~/zerops/useAutomationSettings";
import { useMateTaskChangeStanding } from "~/zerops/useTaskChangeStanding";
import { mateArrivingUntil, matePoseOf } from "@t3tools/client-runtime/zerops";
import { asksPerson } from "@t3tools/shared/threadStatus";
import type { MatePart } from "@t3tools/client-runtime/zerops/mateParts";
import { mateSignInLine, mateSignInNeeded } from "@t3tools/client-runtime/zerops/mateSignIn";
import { useMateSignIn } from "~/zerops/useMateSignIn";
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
  workReference,
  type MateComing,
} from "@t3tools/client-runtime/data";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { CircleAlertIcon } from "lucide-react";
import type { ComponentProps, ReactElement, ReactNode } from "react";

import { MateRowMark } from "~/components/settingsNext/mates/MatesView";
import { useSettingsMateRowReading } from "~/components/settingsNext/mates/useMateConfigurationReading";
import { useComposerDraftStore } from "~/composerDraftStore";
import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { formatShortTimestamp, formatUpcomingTimestamp } from "~/timestampFormat";
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { mateFace } from "~/zerops/mateFace.logic";
import { useAskMate } from "~/zerops/useAskMate";
import { useMateFaceWatch, useMateRestartSaid } from "~/zerops/useMateMoments";
import { useMateNeedsYou, workAsksOf } from "~/zerops/useNeedsYou";
import { useMateAwayNow, useMateOfflineSince } from "~/zerops/useMenuMateReadings";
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
import {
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
import { CardMateSlot, CardMateWrite } from "./overviewSlots";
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
  coming,
  parts,
  conversationsRead,
  outsideHq,
  containerLine,
  containerActions,
  onOpen,
  quiet = false,
  cardPress,
  cardDoors,
  cardAddresses,
  signInAsked,
}: {
  readonly candidate: CandidateRow;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId | undefined;
  readonly groupId: string | undefined;
  /** Its project's flow, whose changes say whether its own waits on the viewer's review. */
  readonly flow: import("~/zerops/projectFlows").ZeropsProjectFlow | undefined;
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
   * On the projects list's row: it says only what the Mate is doing and when, as its menu row
   * does, with no write and no standing rows. The Overview's card does not read it.
   */
  readonly quiet?: boolean;
  /**
   * On the Settings Overview, the press that opens the Mate's detail from its card.
   */
  readonly cardPress?: ReactElement | undefined;
  /** On the Settings Overview, the card's quick doors beside its press. */
  readonly cardDoors?: ReactNode;
  /** On the Settings Overview, the card's address lines under its face and name. */
  readonly cardAddresses?: ReactNode;
  /**
   * Whether its card's Needs you asks its sign-in with its press (`signInAsked`): its line then
   * says its own last words. Absent where no such box stands over it: its own standing decides.
   */
  readonly signInAsked?: boolean | undefined;
}) {
  const projectId = candidate.project.id;
  const waits = useMateNeedsYou(projectId);
  const changeAsks = workAsksOf(waits);
  // What its row in the menu reads (`useProjectMateActivity`): HQ's word, or its socket's.
  const activity: ZeropsAgentActivity | undefined = useProjectMateActivity(projectId);
  const question =
    waits.find((wait) => wait.kind === "mate" && wait.sourceKey === activity?.threadId) ??
    waits.find((wait) => wait.kind === "mate");
  const people = useHqProjectPerson(projectId);
  const mine = people?.waitsOnViewer === true;
  const orgId = useAccountOrgId();
  // Up as its Mates row and menu row read it (`mateRow.up`).
  const { up, automated: markedAutomated } = useProjection(
    mateRow,
    orgId === null ? null : { orgId, projectId },
    NO_MATE_ROW,
  );
  const offlineSince = useMateOfflineSince(projectId, candidate.key);
  const awayNowMs = useMateAwayNow(cardPress === undefined ? offlineSince : undefined);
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
  const standingRows = overviewStandingRows(flow?.changeStandings, projectId, reader);
  const deletion = mateDeletionOfProject(candidate.project);
  const deleting = mateGoing(deletion);
  const pose = matePoseOf(candidate, nowMs, deleting ? "deleting" : "up");
  const inReview = [...changeAsks.keys()].filter(
    (key) => workReference(key).change !== null,
  ).length;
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
    signInAsked ??
    (waitingForSignIn && signInStanding.waitsOnViewer && candidate.group === "connected");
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
  const linkedStanding = useMateTaskChangeStanding(hq?.appId ?? null, hq?.mate?.task);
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
    startQuestion: activity?.asksFor === "start",
    asks,
    automated,
  });
  // Its time: a free automated Mate's, when its last task ended (`mateRowTime`).
  const time = mateRowTime({ view, at: activity?.at, automated });
  // A Mate still coming up, or that never came, says only that: nothing of it is lifted.
  const said =
    view.coming !== undefined
      ? ({ text: undefined, tone: "muted", lift: undefined } satisfies CardMateReading)
      : cardMateReading({
          view,
          question: question?.kind === "mate" ? question.question : undefined,
          read: answered,
          line: cardSecondWords({
            second,
            reply: view.reply,
            askLine,
            pausedUntil: (at) => formatUpcomingTimestamp(at, timestampFormat),
          }),
        });
  const reading: CardMateReading = quiet ? { ...said, lift: undefined } : said;
  const askMate = useAskMate();
  const askToFix = useAskMateToFix();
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
            what: `${name}'s last run failed`,
            error: activity?.errorLine,
            ask: "Find out why, fix it, and carry on.",
          });
        }}
        onOpen={() => onOpen?.()}
        threadId={question?.sourceKey}
      />
    );
  const card = cardPress !== undefined;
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
  if (card) {
    return (
      <SettingsOverviewMateCard
        candidate={candidate}
        coming={view.coming}
        addresses={cardAddresses}
        doors={cardDoors}
        face={faceDrawn}
        groupId={groupId}
        name={name}
        press={cardPress}
      />
    );
  }
  const line =
    // Coming up, in its menu row's words first: one state, one word on every surface.
    view.coming !== undefined ? (
      <CardComingLine coming={view.coming} />
    ) : (
      (containerLine ??
      (second.kind === "deleting" && second.waitsOn !== undefined ? (
        // Someone else's stopped deletion names whom it waits for; only this line reads names.
        <MateDeletionWaitingWords userId={second.waitsOn} />
      ) : undefined))
    );
  const mark = markedAutomated ? <MateAutomatedMark /> : undefined;
  const stamp = (
    <MateRowTime dot={view.dot}>
      <CardMateSlot at={time.at} slot={time.slot} />
    </MateRowTime>
  );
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
        time={stamp}
      />
      {groupId === undefined || quiet || deleting || outsideHq ? null : (
        <OverviewStandingRows groupId={groupId} rows={standingRows} asks={changeAsks} />
      )}
    </>
  );
}

function SettingsOverviewMateCard({
  candidate,
  coming,
  groupId,
  ...card
}: Omit<ComponentProps<typeof MateCard>, "line" | "coming"> & {
  readonly candidate: CandidateRow;
  readonly coming: MateComing | undefined;
  readonly groupId: string | undefined;
}) {
  const projectId = candidate.project.id;
  const orgId = useAccountOrgId();
  const member = useProjection(
    projectMates,
    orgId === null || groupId === undefined ? null : { orgId, groupId },
    NO_PROJECT_MATES,
  )?.find((mate) => mate.projectId === projectId);
  if (coming !== undefined) return <MateCard {...card} line={<CardComingLine coming={coming} />} />;
  if (member === undefined) return <MateCard {...card} />;
  return <ListedOverviewMateCard {...card} candidate={candidate} member={member} />;
}

const NO_MATE_ROW = Atom.make({
  mate: false,
  name: "Mate",
  up: false,
  version: undefined,
  updateFailed: false,
  automated: false,
  moment: undefined,
});
const NO_PROJECT_MATES = Atom.make<ReadonlyArray<ProjectMate> | undefined>(undefined);

/** The card says the Mates row's one ranked line (`useSettingsMateRowReading`). */
function ListedOverviewMateCard({
  candidate,
  member,
  ...card
}: Omit<ComponentProps<typeof MateCard>, "line" | "coming"> & {
  readonly candidate: CandidateRow;
  readonly member: ProjectMate;
}) {
  const { line, automated } = useSettingsMateRowReading(
    member,
    candidate.project.id,
    candidate,
  ).reading;
  return (
    <MateCard
      {...card}
      mark={automated ? <MateAutomatedMark /> : undefined}
      line={
        line === undefined ? undefined : (
          <>
            {"mark" in line && line.mark && <MateRowMark mark={line.mark} />}
            <span className="truncate">{line.text}</span>
          </>
        )
      }
    />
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
