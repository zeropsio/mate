/**
 * Whose Mate it is (`MateOwnerMark`), on the corner of a project page row's 40 px face, 16 px,
 * ringed in the card's ground.
 */
const OWNER_ON_PAGE = "top-auto -right-1.5 -bottom-1.5 left-auto size-4 text-4xs ring-2 ring-card";
/** Whose Mate it is (`MateOwnerMark`), on a row's 32 px face, 14 px, ringed in the row's ground. */
const OWNER_ON_ROW = "top-auto -right-1 -bottom-0.75 left-auto size-3.5 text-4xs ring-2 ring-card";

/**
 * A Mate on its project's card, read as its row in the menu reads it (`useMateFaceLine`): the one
 * face, the same owner's mark, the same line 2 and the same right edge with its time. What waits
 * on the viewer is its card's Needs you's. On its project's own page, the same reading as one of
 * the page's rows (`ProjectMateRow`).
 */
import { mateCrewLines, mateRow } from "@t3tools/client-runtime/data/projections/mate";
import { mateCrewPulse, type CrewPulseLine } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { NO_MATE_ROW } from "~/zerops/mateRowFallback";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import type { CandidateRow } from "@t3tools/client-runtime/zerops/projections";
import type { MateComing } from "@t3tools/client-runtime/data";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { CircleAlertIcon, MessageCircleIcon } from "lucide-react";
import type { ComponentType, ReactElement, ReactNode } from "react";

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
import { MateServicesNotBuiltMark } from "../MateServicesNotBuilt";
import { MateOwnerMark } from "../MateOwnerMark";
import { CrewPulseRow } from "../crew/CrewPulseRow";
import { MateFace } from "../primitives";
import { mateBornLine, mateBornLineText } from "../SidebarMateRow.logic";
import { MateDeletionWaitingWords } from "../SidebarMateDeletingLine";
import { useMateFaceLine } from "../mateFaceLine";
import { CardMateSlot } from "./overviewSlots";
import { MateRow, MateRowTime } from "../system/MateRow";
import { cardMateReading, cardSecondWords, type CardMateReading } from "./projectCard.logic";
import { Button } from "~/components/ui/button";
import { drawn } from "./flowSteps";
import type { ProjectMateRowProps } from "../project/ProjectMateRow";

const NO_CREW_LINES = Atom.make<ReadonlyArray<CrewPulseLine>>([]);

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
  signInAsked,
  pageRow: PageRowView,
  vault,
  onConversation,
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
  /**
   * Whether its card's Needs you asks its sign-in with its press (`signInAsked`): its line then
   * says its own last words. Absent where no such box stands over it: its own standing decides.
   */
  readonly signInAsked?: boolean | undefined;
  /**
   * On its project's own page: drawn as one of the page's rows (`ProjectMateRow`, which the page
   * brings with it) — its face at 40 px, its app's button and its Vault at the row's end.
   */
  readonly pageRow?: ComponentType<ProjectMateRowProps> | undefined;
  /** Its vault's page, as a link element: its row's Vault. */
  readonly vault?: ReactElement | undefined;
  /** Opens its conversation: its row's press where what it says needs the person. */
  readonly onConversation?: (() => void) | undefined;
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
  const { automated: markedAutomated, mine } = useProjection(
    mateRow,
    orgId === null ? null : { orgId, projectId },
    NO_MATE_ROW,
  );
  // Its crews' lines (`mateCrewLines`), a colleague's naming its owner where one waits on them.
  const crewLines = useProjection(
    mateCrewLines,
    orgId === null ? null : { orgId, projectId },
    NO_CREW_LINES,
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
    reviewWaits: inReview > 0,
    signInAsked,
    draftWords: true,
  });
  // A Mate still coming up, or that never came, says only that.
  const reading: CardMateReading =
    view.coming !== undefined
      ? { text: undefined, tone: "muted" }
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
  // Its crews' one line (`mateCrewPulse`). It comes with the card, whose first fill waits for HQ's
  // Mates (`useBoardWhileSeen`); where they answer later, or a crew starts, it opens in the row.
  const crewLine = mateCrewPulse(crewLines);
  const crew =
    crewLine === null || view.coming !== undefined || deleting || outsideHq ? null : (
      <CrewPulseRow line={crewLine} named={crewLines.length > 1} />
    );
  const faceDrawn = (
    <>
      <MateFace
        cues={face.cues}
        greets
        known={known}
        restarting={face.restarting}
        shape={shape}
        size={PageRowView === undefined ? 32 : 40}
        state={view.face}
        tint={tint}
      />
      {badge === null ? null : (
        <MateOwnerMark
          className={PageRowView === undefined ? OWNER_ON_ROW : OWNER_ON_PAGE}
          seat={badge}
        />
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
      ) : undefined))
    );
  const mark = (
    <>
      <MateServicesNotBuiltMark projectId={projectId} />
      {markedAutomated ? <MateAutomatedMark /> : null}
    </>
  );
  const stamp = (
    // A row of the page says a failure in its red line: no second red mark by the name.
    <MateRowTime
      dot={PageRowView !== undefined && reading.tone === "failed" ? undefined : view.dot}
    >
      <CardMateSlot at={time.at} slot={time.slot} />
    </MateRowTime>
  );
  if (PageRowView !== undefined) {
    // Its app and its vault are there once it is: not while it comes up, goes, or is outside HQ.
    const doors = view.coming === undefined && !deleting && !outsideHq;
    // What it says needs the person (an error, a question to them): its conversation, one press.
    const needs = reading.tone === "failed" || (question !== undefined && reading.tone === "ink");
    return (
      <PageRowView
        app={doors && groupId !== undefined ? { groupId, mateProjectId: projectId } : undefined}
        face={faceDrawn}
        fix={
          drawn(containerActions) ? (
            containerActions
          ) : needs && onConversation !== undefined ? (
            <Button onClick={onConversation} size="sm" variant="secondary">
              <MessageCircleIcon aria-hidden="true" />
              Conversation
            </Button>
          ) : undefined
        }
        line={line}
        mark={mark}
        name={name}
        onOpen={onOpen}
        reading={reading}
        theirs={mine === false}
        time={stamp}
        vault={doors ? vault : undefined}
      />
    );
  }
  return (
    <MateRow
      actions={containerActions}
      face={faceDrawn}
      line={line}
      crew={crew}
      mark={mark}
      name={name}
      onOpen={onOpen}
      reading={reading}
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
