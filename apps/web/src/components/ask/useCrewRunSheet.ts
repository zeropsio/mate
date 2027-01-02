/**
 * The task of a crew's run as its sheet draws it away from its card (the review's `crew-run`):
 * read off the crew's own feed, as the run's card in a conversation is (`CrewRunRow`), with the
 * card's presses, so the sheet opens from any page. A start up next with no run yet says so.
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, type ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useMemo } from "react";

import { useHourClock } from "../../hooks/useHourClock";
import { buildThreadRouteParams } from "~/threadRoutes";
import { crewCommandKey } from "~/zerops/crew/crewAct";
import { useCrew } from "~/zerops/crew/useCrew";
import { useNowMs } from "~/zerops/useNowMs";
import { crewCardActions } from "./CrewChangeCard";
import { useCrewReportFaces } from "./CrewReport";
import { useCrewRunNow } from "./CrewRunCard";
import {
  crewCopiesMade,
  crewOnCard,
  type CrewPressUnderWay,
  withCrewPress,
} from "./crewOnCard.logic";
import type { CrewTaskPanelRead } from "./crewTaskPanel";
import { endedWhen } from "./EndedRunRow";
import { useCrewTaskFrame } from "./useCrewTaskCard";

/** The crew whose run's task the sheet shows, in its Mate. */
export interface CrewRunSheetTarget {
  /** Its Mate's environment, as a review's target or a Draft's crew at work (`ProcessCrew.run`) names it. */
  readonly environmentId: string;
  readonly crewId: string;
}

export function useCrewRunSheet(
  target: CrewRunSheetTarget,
  /** Closes the sheet: a crewmate's conversation it opens takes its place. */
  onClose: () => void,
): {
  /** `null` while the crew has neither a run nor a start up next. */
  readonly read: CrewTaskPanelRead | null;
  /** The run dialog its presses open, mounted beside the sheet. */
  readonly dialog: ReactNode;
  /** The crew's press under way, for a field of the sheet's own (`CrewTellField`). */
  readonly pressing: CrewPressUnderWay | null;
  /** What `read.refused` refused was words told to the lead: that field says it, while it is open. */
  readonly refusedTell: boolean;
} {
  const environmentId = EnvironmentId.make(target.environmentId);
  const { crewId } = target;
  const { snapshot } = useCrew(environmentId, crewId);
  const { card, dialog, endedAt, onAct, onReply, onPiece, pressing, refused, refusedTell } =
    useCrewRunNow({ environmentId, crewId });
  const { crewName, faces, faceOpens } = useCrewReportFaces(environmentId, null, crewId);
  const frame = useCrewTaskFrame(environmentId);
  const navigate = useNavigate();
  const clock = useHourClock();
  const nowMs = useNowMs(false);
  // Its start waits up next while no run of the crew's stands.
  const upNext = card === null ? (snapshot?.upNext ?? null) : null;
  const title = upNext?.task ?? snapshot?.crew?.briefTitle ?? "";
  const read = useMemo((): CrewTaskPanelRead | null => {
    const standing = crewOnCard({
      proposal: null,
      pressed: false,
      // Only for a task: a crew's copies with none are its own, never a card's.
      copies:
        card === null || snapshot === null
          ? null
          : crewCopiesMade(snapshot.crewmates, frame.mate.name),
      run: card,
      short: null,
      you: frame.you,
      removed: false,
      upNext:
        upNext === null
          ? null
          : { crew: snapshot?.crew?.name ?? null, behind: upNext.behind ?? null },
      endedWhen: endedWhen(endedAt, nowMs, clock),
      mateName: frame.mate.name,
    });
    if (standing === null) return null;
    // A crewmate's conversation, where the reader tells it what to change: the sheet gives way.
    const onOpenChat = (chat: ThreadId) => {
      onClose();
      void navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(scopeThreadRef(environmentId, chat)),
      });
    };
    return {
      title,
      crew: withCrewPress(
        { ...standing, name: crewName ?? standing.name },
        pressing,
        crewCommandKey,
      ),
      frame,
      actions: crewCardActions({
        onAct,
        onReply,
        onPiece,
        faces,
        onOpenChat,
        // A crewmate's conversation, as the app bar's crews open it: the sheet gives way.
        faceOpens: (handle) => {
          const press = faceOpens?.(handle) ?? null;
          return press === null
            ? null
            : () => {
                onClose();
                press();
              };
        },
      }),
      brief: null,
      usage: card?.usage ?? [],
      refused,
    };
  }, [
    card,
    clock,
    crewName,
    endedAt,
    environmentId,
    faceOpens,
    faces,
    frame,
    navigate,
    nowMs,
    onAct,
    onClose,
    onPiece,
    onReply,
    pressing,
    refused,
    title,
    upNext,
  ]);
  return { read, dialog, pressing, refusedTell };
}
