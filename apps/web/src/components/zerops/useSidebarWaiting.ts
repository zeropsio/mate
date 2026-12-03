import { useNavigate } from "@tanstack/react-router";
import {
  shownHqAppChangesAtom,
  shownHqNavigationAtom,
  type BoardAsk,
} from "@t3tools/client-runtime/data";
import { boardAskLocation } from "./SidebarWaiting";
import { hqOffer } from "@t3tools/shared/hqOffers";
import {
  assignCandidateMateTints,
  hasMate,
  mateShapeOf,
  projectNameInApp,
  readZeropsMembership,
} from "@t3tools/client-runtime/zerops";
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { useCallback, useEffect, useMemo, useRef } from "react";

import { useBoardWaits, useOrgTaskSource } from "~/zerops/useTaskSourceSettings";
import {
  mateReviewWait,
  mateAttention,
  type NeedsYouMate,
  type WaitingItem,
  type WaitingRelease,
} from "~/zerops/waiting.logic";

import type { ZeropsAgentActivity } from "~/zerops/agentActivity";
import { crewTaskReviewable } from "~/zerops/crew/crewDigest";
import { useMateCrews } from "~/zerops/crew/useCrew";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { useAtomValue } from "@effect/atom-react";
import { useSidebarReveal } from "~/zerops/sidebarReveal";
import { useMenuRows } from "~/zerops/useMenuRows";
import { useMateRowActivity } from "~/zerops/useMenuMateReadings";
import { useMatesActivity } from "~/zerops/useZeropsAgentActivity";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { applicationChangeStandings } from "~/components/zerops/SidebarProjectReview.logic";
import { useSignInWaits } from "~/zerops/useSignInWaits";
import { useWaitsOnViewer } from "~/zerops/useZeropsMateOwners";

/**
 * Attention shown directly on Mate tiles and project cards.
 */
export function useWaitsOf<T extends ZeropsCandidate>(input: {
  readonly candidates: ReadonlyArray<T>;
  readonly activityOf: (candidate: T) => ZeropsAgentActivity | undefined;
}): ReadonlyArray<WaitingItem> {
  const { activityOf, candidates } = input;
  const order = useSidebarReveal((state) => state.mateOrder);
  const tints = useMemo(() => assignCandidateMateTints(candidates), [candidates]);
  // Its changes waiting for your review, read off the project flow the row reads.
  const changes = useAtomValue(shownHqAppChangesAtom);
  const apps = useAtomValue(shownHqNavigationAtom, (read) => read.structure?.apps);
  const waitsOnViewer = useWaitsOnViewer();
  const signInOf = useSignInWaits(candidates);
  const viewerSubject = useZeropsSessionOptional()?.user?.id;
  const crews = useMateCrews(
    useMemo(
      () => candidates.flatMap((candidate) => (hasMate(candidate) ? [candidate.project.id] : [])),
      [candidates],
    ),
  );
  // The Board tasks HQ says wait on the viewer, whether or not their Mate is listed here.
  const boards = useBoardWaits();
  // Its changes as its menu line reads them, the project's code changes that are its own.
  const changesOf = useCallback(
    (candidate: T, groupId: string) =>
      applicationChangeStandings(changes[groupId])?.filter(
        (change) => change.mateProjectId === candidate.project.id,
      ) ?? [],
    [changes],
  );
  const mates = useMemo(
    () =>
      candidates.flatMap((candidate): ReadonlyArray<NeedsYouMate> => {
        if (!hasMate(candidate)) return [];
        const projectId = candidate.project.id;
        const tint = tints.get(projectId) ?? "slate";
        const crew = crews.get(projectId);
        const signIn = signInOf(candidate);
        const groupId = readZeropsMembership(candidate.project).groupId;
        const name = projectNameInApp(candidate.project);
        const review =
          groupId === undefined
            ? undefined
            : mateReviewWait({
                changes: changesOf(candidate, groupId),
                asks: apps?.find((app) => app.id === groupId)?.asks,
                mate: candidate.project.hq?.mate,
                groupId,
                viewer: viewerSubject,
                mateName: name,
              });
        const task = candidate.project.hq?.mate?.task;
        const taken = candidate.project.hq?.mate?.taken;
        return [
          {
            projectId,
            name,
            tint,
            shape: mateShapeOf(candidate.project, tint),
            ...(candidate.environmentId === undefined
              ? {}
              : { environmentId: candidate.environmentId }),
            connected: candidate.group === "connected",
            mine: waitsOnViewer(projectId),
            activity: activityOf(candidate),
            ...(signIn === undefined ? {} : { signIn }),
            ...(review === undefined ? {} : { review }),
            ...(crew?.crew == null
              ? {}
              : {
                  crew: {
                    digest: crew.crew,
                    current: crew.current,
                    reviewable: crewTaskReviewable(crew.crew, crew.logins, viewerSubject),
                  },
                }),
            ...(task == null ? {} : { task }),
            ...(groupId === undefined ? {} : { appId: groupId }),
            ...(taken === undefined ? {} : { taken }),
          },
        ];
      }),
    [activityOf, apps, candidates, changesOf, crews, signInOf, tints, viewerSubject, waitsOnViewer],
  );
  // What the person set aside until it changes, theirs on every device (HQ's snoozes).
  const snoozeRead = useOrgTaskSource("hqSnoozes").read.setting;
  const snoozes = snoozeRead.state === "known" ? snoozeRead.held : undefined;
  return useMemo(
    () =>
      mateAttention({
        mates,
        order,
        asked: boards.asksYou,
        snoozes,
      }),
    [boards, mates, order, snoozes],
  );
}

/** Navigation's compact release offers for the projects the menu can name. */
export function useOfferedReleases(): ReadonlyArray<WaitingRelease> | undefined {
  const apps = useAtomValue(shownHqNavigationAtom, (read) => read.structure?.apps);
  return useMemo(
    () =>
      apps?.flatMap((app) => {
        const offer = app.releaseOffer;
        if (
          offer == null ||
          !offer.gate.allow ||
          offer.inFlight !== null ||
          hqOffer(app.can, "release").kind !== "allowed"
        )
          return [];
        return [
          {
            groupId: app.id,
            name: app.name,
            ahead: offer.summaryRead === "pending" ? undefined : offer.summary.total,
            changeCount: offer.summaryRead === "pending" ? undefined : offer.summary.changeCount,
          },
        ];
      }),
    [apps],
  );
}

/** Read the display items for the Mates held by the menu. */
export function useMateAttention(options?: {
  readonly text?: boolean;
}): ReadonlyArray<WaitingItem> {
  const { listing } = useZeropsCandidates();
  const held = useMemo(() => heldCandidates(listing).rows, [listing]);
  const { rows } = useMenuRows(held);
  const activityOf = useMateRowActivity(useMatesActivity(options?.text !== true));
  return useWaitsOf({ candidates: rows, activityOf });
}

/** A key typed into a field is the field's: ⌥↓ moves a caret there. */
function typedIntoField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** ⌥↓ walks the same rows the badge counts. */
export function useBoardWaitingNext(items: ReadonlyArray<BoardAsk>, enabled: boolean) {
  const navigate = useNavigate();
  const last = useRef<BoardAsk | undefined>(undefined);
  useEffect(() => {
    if (!enabled || items.length === 0) return;
    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        !event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.key !== "ArrowDown" ||
        typedIntoField(event.target)
      )
        return;
      const previous = items.findIndex(
        (item) => item.appId === last.current?.appId && item.key === last.current?.key,
      );
      const next = items[(previous + 1) % items.length];
      if (next === undefined) return;
      event.preventDefault();
      last.current = next;
      void navigate(boardAskLocation(next));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, items, navigate]);
}
