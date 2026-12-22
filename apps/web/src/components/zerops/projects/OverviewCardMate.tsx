/**
 * Whose Mate it is (`MateOwnerMark`), on the corner of a card's 64 px face, ringed in the card's
 * ground.
 */
const OWNER_ON_CARD =
  "top-auto -right-0.75 -bottom-0.75 left-auto size-5.5 text-caption ring-2 ring-muted";

/**
 * A Mate on its project's card, read as its row in the menu reads it (`useMateFaceLine`): the one
 * face, the same owner's mark, the same line 2 and the same right edge with its time. What waits
 * on the viewer is lifted with its buttons, answered in place (`CardMateWrite`).
 */
import { mateRow } from "@t3tools/client-runtime/data/projections/mate";
import { NO_MATE_ROW } from "~/zerops/mateRowFallback";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import type { CandidateRow } from "@t3tools/client-runtime/zerops/projections";
import type { MateComing } from "@t3tools/client-runtime/data";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { CircleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { formatUpcomingTimestamp } from "~/timestampFormat";
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import { useMateNeedsYou } from "~/zerops/useNeedsYou";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { useProjectMateActivity } from "~/zerops/useZeropsAgentActivity";
import { useHqProjectPerson, zeropsMateOwnerOf } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { MateAutomatedMark } from "../MateAutomatedMark";
import { MateOwnerMark } from "../MateOwnerMark";
import { MateFace } from "../primitives";
import { mateBornLine, mateBornLineText } from "../SidebarMateRow.logic";
import { MateDeletionWaitingWords } from "../SidebarMateDeletingLine";
import { useMateFaceLine } from "../mateFaceLine";
import { CardMateSlot } from "./overviewSlots";
import { MateRowTime } from "../system/MateRow";
import { cardMateReading, cardSecondWords, type CardMateReading } from "./projectCard.logic";
import { PlaceDoors } from "../place/PlaceDoors";
import { OverviewMateCard } from "../system/MateCard";

export function OverviewCardMate({
  candidate,
  name,
  tint,
  shape,
  groupId,
  coming,
  conversationsRead,
  outsideHq,
  containerLine,
  containerActions,
  onOpen,
  onVault,
  spent,
}: {
  readonly candidate: CandidateRow;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId | undefined;
  readonly groupId: string | undefined;
  /** Still coming up, or never came, as its menu row reads it (`useMateComingOf`). */
  readonly coming?: MateComing | undefined;
  readonly conversationsRead: boolean;
  readonly outsideHq: boolean;
  /** What its container says first, where it says something: coming up, a failed connect. */
  readonly containerLine: ReactNode;
  /** A verb its container needs (Start, Remove). */
  readonly containerActions: ReactNode;
  readonly onOpen: (() => void) | undefined;
  /** Opens the page's vault drawer on this Mate's own values: its card's Vault door. */
  readonly onVault?: (() => void) | undefined;
  /** On its project's page, what it spent this month where it is automated: its card says it. */
  readonly spent?: string | undefined;
}) {
  const projectId = candidate.project.id;
  const { items: waits, changes: reviews } = useMateNeedsYou(projectId);
  // What its row in the menu reads (`useProjectMateActivity`): HQ's word, or its socket's.
  const activity: ZeropsAgentActivity | undefined = useProjectMateActivity(projectId);
  const question =
    waits.find((wait) => wait.kind === "mate" && wait.sourceKey === activity?.threadId) ??
    waits.find((wait) => wait.kind === "mate");
  const people = useHqProjectPerson(projectId);
  const orgId = useAccountOrgId();
  const { automated: markedAutomated } = useProjection(
    mateRow,
    orgId === null ? null : { orgId, projectId },
    NO_MATE_ROW,
  );
  const session = useZeropsSessionOptional();
  const viewer = session?.user?.id;
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const inReview = reviews.length;
  // Its face, its line and its time as its menu row says them (`useMateFaceLine`): the same words
  // in both places. The card says its unsent draft's words itself.
  const { view, face, known, badge, deleting, askLine, second, time, answered } = useMateFaceLine({
    candidate,
    activity,
    coming,
    conversationsRead,
    owner: zeropsMateOwnerOf(people?.owner, viewer),
    timestampFormat,
    reviewWaits: inReview > 0,
    draftWords: true,
  });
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
  const faceDrawn = (
    <>
      <MateFace
        cues={face.cues}
        greets
        known={known}
        restarting={face.restarting}
        shape={shape}
        size={64}
        state={view.face}
        tint={tint}
      />
      {badge === null ? null : <MateOwnerMark className={OWNER_ON_CARD} seat={badge} />}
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
      ) : undefined))
    );
  const mark = markedAutomated ? <MateAutomatedMark /> : undefined;
  const stamp = (
    <MateRowTime dot={view.dot}>
      <CardMateSlot at={time.at} slot={time.slot} />
    </MateRowTime>
  );
  // On its project's page (`OverviewMateCard`): its main preview is behind its door, with nothing
  // merged yet too (its pop says so and leads to its tasks), and its vault is beside it. Its
  // changes are its tasks' and the Board's, never counted on the card. What it asks is answered
  // in its conversation and on the Board, so the card lifts nothing; only a verb its container
  // needs (Start) stands on it.
  const doorsAvailable = view.coming === undefined && !deleting && !outsideHq;
  return (
    <OverviewMateCard
      actions={containerActions}
      doors={
        doorsAvailable ? (
          <PlaceDoors
            look="card"
            name={name}
            sites={groupId === undefined ? undefined : { groupId, mateProjectId: projectId }}
            vault={onVault === undefined ? undefined : { onOpen: onVault }}
          />
        ) : undefined
      }
      face={faceDrawn}
      line={line}
      mark={mark}
      name={name}
      onOpen={onOpen}
      reading={{ ...said, lift: undefined }}
      spent={markedAutomated ? spent : undefined}
      time={stamp}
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
