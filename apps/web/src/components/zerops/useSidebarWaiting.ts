import { useAtomValue } from "@effect/atom-react";
import { shownHqNavigationAtom, type NeedsYouItem } from "@t3tools/client-runtime/data";
import { rowFace, rowName } from "~/zerops/mateRowFallback";
import { hasMate } from "@t3tools/client-runtime/zerops";
import { crewRunStanding } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { useCallback, useEffect, useMemo } from "react";

import { useMateCrews } from "~/zerops/crew/useCrew";
import { nextWaitingMate, useSidebarReveal } from "~/zerops/sidebarReveal";
import { useMenuRows } from "~/zerops/useMenuRows";
import { useMateRowActivity } from "~/zerops/useMenuMateReadings";
import { useNeedsYou } from "~/zerops/useNeedsYou";
import { useBoardWaits } from "~/zerops/useTaskSourceSettings";
import { useMatesActivity } from "~/zerops/useZeropsAgentActivity";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { useMateRows } from "~/zerops/useMateRows";
import {
  needsYouList,
  waitingNextKey,
  waitingProjectId,
  type WaitingItem,
} from "~/zerops/waiting.logic";
import { waitingRowOf, waitingTaskKey, type WaitingRowFacts } from "~/zerops/waitingRow";

/**
 * Give each owner item its web row without changing its membership, newest first within each Mate.
 * The count is the badge's number, the presses the list owes (`needsYouList`): none until every read
 * it sums answered (`NeedsYouRead.whole`), so it never counts up while the page loads.
 */
export function useViewerWaits(options?: { readonly text?: boolean }): {
  readonly items: ReadonlyArray<WaitingItem>;
  readonly count: number;
} {
  const needs = useNeedsYou();
  const { listing } = useZeropsCandidates();
  const held = useMemo(() => heldCandidates(listing).rows, [listing]);
  const { rows } = useMenuRows(held);
  const mates = useMemo(() => rows.filter(hasMate), [rows]);
  const mateIds = useMemo(() => mates.map(({ project }) => project.id), [mates]);
  const activityOf = useMateRowActivity(useMatesActivity(options?.text !== true));
  const order = useSidebarReveal((state) => state.mateOrder);
  const crews = useMateCrews(mateIds);
  const apps = useAtomValue(shownHqNavigationAtom, (read) => read.structure?.apps);
  const { items: boardDetails } = useBoardWaits();
  const mateRows = useMateRows();
  const crewViews = useMemo(
    () =>
      new Map(
        [...crews].map(([projectId, { crew, current, environmentId }]) => [
          projectId,
          {
            environmentId,
            standing:
              crew === null
                ? undefined
                : crewRunStanding(
                    { overview: crew, current, mine: mateRows[projectId]?.actsForViewer === true },
                    null,
                  ),
          },
        ]),
      ),
    [crews, mateRows],
  );
  const viewMates = useMemo(() => {
    return new Map(
      mates.map((candidate) => {
        const { project, environmentId } = candidate;
        const { tint, shape } = rowFace(mateRows, project.id);
        return [
          project.id,
          {
            place: {
              projectId: project.id,
              name: rowName(mateRows, project.id),
              tint,
              shape,
              environmentId,
            },
            activity: activityOf(candidate),
            task: project.hq?.mate?.task,
            appName: mateRows[project.id]?.application?.name,
          },
        ] as const;
      }),
    );
  }, [mates, mateRows, activityOf]);
  const items = useMemo(() => {
    const facts: WaitingRowFacts = {
      mates: viewMates,
      faceOf: (id) => ({ name: rowName(mateRows, id), ...rowFace(mateRows, id) }),
      crews: crewViews,
      appNames: new Map(apps?.map((app) => [app.id, app.name])),
      taskTitles: new Map(
        boardDetails.map(({ appId, key, title }) => [waitingTaskKey(appId, key), title]),
      ),
    };
    const rank = new Map(order.map((id, index) => [id, index]));
    const rankOf = (item: NeedsYouItem) =>
      ("projectId" in item && item.projectId !== null ? rank.get(item.projectId) : undefined) ??
      order.length + Number(item.kind === "release-failed");
    return needs.items
      .toSorted((left, right) => rankOf(left) - rankOf(right))
      .map((item) => waitingRowOf(item, facts));
  }, [apps, boardDetails, crewViews, mateRows, needs.items, order, viewMates]);
  const count = useMemo(() => needsYouList(items).count, [items]);
  return { items, count: needs.whole ? count : 0 };
}

/** A key typed into a field is the field's: ⌥↓ moves a caret there. */
function typedIntoField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** The next Mate that needs the viewer, shown in the menu — ⌥↓, or `next()`. */
export function useWaitingNext(input: {
  /** What needs the viewer (`needsYou`): each Mate it is about, in its order. */
  readonly items: ReadonlyArray<WaitingItem>;
  /** The Mate whose conversation is open: where "next" starts when nothing else is in view. */
  readonly activeProjectId: string | null;
  /** Called before a Mate is shown — a phone's menu opens first. */
  readonly beforeReveal?: (() => void) | undefined;
  readonly enabled: boolean;
}): () => void {
  const { items, activeProjectId, beforeReveal, enabled } = input;
  const next = useCallback(() => {
    const { cursor, reveal, mateOrder } = useSidebarReveal.getState();
    const waiting = [...new Set(items.flatMap((item) => waitingProjectId(item) ?? []))];
    // The whole menu's order, so a cursor on a Mate that waits on nobody
    // still says where "next" starts.
    const target = nextWaitingMate(
      mateOrder.length > 0 ? mateOrder : waiting,
      new Set(waiting),
      cursor ?? activeProjectId,
    );
    if (target === undefined) return;
    beforeReveal?.();
    reveal({ kind: "mate", projectId: target });
  }, [activeProjectId, beforeReveal, items]);

  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !waitingNextKey(event) || typedIntoField(event.target)) return;
      event.preventDefault();
      next();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [enabled, next]);

  return next;
}
