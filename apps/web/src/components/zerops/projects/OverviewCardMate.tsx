/**
 * Whose Mate it is (`MateOwnerMark`), on the corner of a card's 64 px face, ringed in the card's
 * ground.
 */
const OWNER_ON_CARD =
  "top-auto -right-0.75 -bottom-0.75 left-auto size-5.5 text-caption ring-2 ring-muted";
/** Whose Mate it is (`MateOwnerMark`), on a row's 32 px face, 14 px, ringed in the row's ground. */
const OWNER_ON_ROW = "top-auto -right-1 -bottom-0.75 left-auto size-3.5 text-4xs ring-2 ring-card";

/**
 * A Mate on its project's card, read as its row in the menu reads it (`useMateFaceLine`): the one
 * face, the same owner's mark, the same line 2 and the same right edge with its time. What waits
 * on the viewer is lifted with its buttons, answered in place (`CardMateWrite`).
 */
import {
  hqMatesAnswered,
  mateCrewLines,
  mateRow,
} from "@t3tools/client-runtime/data/projections/mate";
import { mateCrewPulse, type CrewPulseLine } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { NO_MATE_ROW } from "~/zerops/mateRowFallback";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import type { MatePart } from "@t3tools/client-runtime/zerops/mateParts";
import type { CandidateRow } from "@t3tools/client-runtime/zerops/projections";
import type { MateComing } from "@t3tools/client-runtime/data";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { CircleAlertIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { formatShortTimestamp, formatUpcomingTimestamp } from "~/timestampFormat";
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { useAskMate } from "~/zerops/useAskMate";
import { useMateNeedsYou, workAsksOf } from "~/zerops/useNeedsYou";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { useProjectMateActivity } from "~/zerops/useZeropsAgentActivity";
import {
  useHqPersonNames,
  useHqProjectPerson,
  zeropsMateOwnerOf,
} from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { MateAutomatedMark } from "../MateAutomatedMark";
import { MateOwnerMark } from "../MateOwnerMark";
import { CrewPulseRow } from "../crew/CrewPulseRow";
import { MateFace } from "../primitives";
import { mateBornLine, mateBornLineText } from "../SidebarMateRow.logic";
import { MateDeletionWaitingWords } from "../SidebarMateDeletingLine";
import { useMateFaceLine } from "../mateFaceLine";
import { CardMateSlot, CardMateWrite } from "./overviewSlots";
import { MateRow, MateRowTime } from "../system/MateRow";
import { cardMateReading, cardSecondWords, type CardMateReading } from "./projectCard.logic";
import { OverviewStandingRows } from "./OverviewStandingRows";
import { overviewStandingRows } from "./projectsPageRows";
import { PlaceDoors } from "../place/PlaceDoors";
import { OverviewMateCard } from "../system/MateCard";

const NO_CREW_LINES = Atom.make<ReadonlyArray<CrewPulseLine>>([]);
const MATES_UNANSWERED = Atom.make(false);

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
  signInAsked,
  card = false,
  onVault,
  spent,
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
   * does, with no write and no standing rows.
   */
  readonly quiet?: boolean;
  /**
   * Whether its card's Needs you asks its sign-in with its press (`signInAsked`): its line then
   * says its own last words. Absent where no such box stands over it: its own standing decides.
   */
  readonly signInAsked?: boolean | undefined;
  /**
   * On its project's own page: the same reading as a card in the Mates grid (`OverviewMateCard`) — its
   * face at 64 px, its main preview's and its Vault's doors at the card's foot.
   */
  readonly card?: boolean;
  /** Opens the page's vault drawer on this Mate's own values: its card's Vault door. */
  readonly onVault?: (() => void) | undefined;
  /** On its project's page, what it spent this month where it is automated: its card says it. */
  readonly spent?: string | undefined;
}) {
  const projectId = candidate.project.id;
  const { items: waits, changes: reviews } = useMateNeedsYou(projectId);
  const changeAsks = workAsksOf(waits);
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
  // Its crews' lines (`mateCrewLines`), a colleague's naming its owner where one waits on them.
  const crewLines = useProjection(
    mateCrewLines,
    orgId === null ? null : { orgId, projectId },
    NO_CREW_LINES,
  );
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
    signInAsked,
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
  const reading: CardMateReading = quiet ? { ...said, lift: undefined } : said;
  // Its crews' one line (`mateCrewPulse`). It comes with the card, whose first fill waits for HQ's
  // Mates (`useBoardWhileSeen`), or not until the card is drawn anew: a read that answered after
  // the card stood would push it in under the reader.
  const matesSaid = useProjection(hqMatesAnswered, orgId, MATES_UNANSWERED);
  const [crewsWithCard] = useState(matesSaid);
  const crewLine = crewsWithCard ? mateCrewPulse(crewLines) : null;
  const crew =
    crewLine === null || view.coming !== undefined || deleting || outsideHq ? null : (
      <CrewPulseRow line={crewLine} named={crewLines.length > 1} />
    );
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
  const faceDrawn = (
    <>
      <MateFace
        cues={face.cues}
        greets
        known={known}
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
      ) : undefined))
    );
  const mark = markedAutomated ? <MateAutomatedMark /> : undefined;
  const stamp = (
    <MateRowTime dot={view.dot}>
      <CardMateSlot at={time.at} slot={time.slot} />
    </MateRowTime>
  );
  if (card) {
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
        reading={{ ...reading, lift: undefined }}
        spent={markedAutomated ? spent : undefined}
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
        crew={quiet ? null : crew}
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
