import { useAtomValue } from "@effect/atom-react";
import { shownHqNavigationAtom, type NeedsYouItem } from "@t3tools/client-runtime/data";
import { rowFace, rowName } from "~/zerops/mateRowFallback";
import { hasMate } from "@t3tools/client-runtime/zerops";
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import { crewRunStanding } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { useCallback, useEffect, useMemo } from "react";

import { useMateCrews } from "~/zerops/crew/useCrew";
import { nextWaitingMate, useSidebarReveal } from "~/zerops/sidebarReveal";
import { useMateRowActivity } from "~/zerops/useMenuMateReadings";
import { useNeedsYou } from "~/zerops/useNeedsYou";
import { useMatesActivity } from "~/zerops/useZeropsAgentActivity";
import { ownChiefCandidateAtom } from "~/zerops/useZeropsCandidates";
import { useMateRows } from "~/zerops/useMateRows";
import { needsYouList, waitingNextKey, type WaitingItem } from "~/zerops/waiting.logic";
import { waitingProjectId } from "~/zerops/waitingKinds";
import { sharedAccountsOf, waitingRowOf, type WaitingRowFacts } from "~/zerops/waitingRow";

/**
 * Give each owner item its web row without changing its membership, newest first within each Mate.
 * The count is the badge's number, the presses the list owes (`needsYouList`): null, not known, until
 * every read it sums answered (`NeedsYouRead.whole`), so it never counts up while the page loads and
 * nothing says that nothing waits.
 */
export function useViewerWaits(
  /** The menu's rows (`useMenuRows`), as the surface drawing the list holds them. */
  rows: ReadonlyArray<ZeropsCandidate>,
  options?: { readonly text?: boolean },
): {
  readonly items: ReadonlyArray<WaitingItem>;
  readonly count: number | null;
} {
  const needs = useNeedsYou();
  const chief = useAtomValue(ownChiefCandidateAtom);
  // The menu's rows and the person's own Chief, which heads the menu and is none of them: what it
  // asks says why, as any Mate's does.
  const mates = useMemo(
    () => [...rows.filter(hasMate), ...(chief === undefined ? [] : [chief])],
    [chief, rows],
  );
  const mateIds = useMemo(() => mates.map(({ project }) => project.id), [mates]);
  const activityOf = useMateRowActivity(useMatesActivity(options?.text !== true));
  const order = useSidebarReveal((state) => state.mateOrder);
  const crews = useMateCrews(mateIds);
  const apps = useAtomValue(shownHqNavigationAtom, (read) => read.structure?.apps);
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
              ...(candidate === chief ? { chief: true as const } : {}),
              environmentId,
            },
            activity: activityOf(candidate),
            task: project.hq?.mate?.task,
            appName: mateRows[project.id]?.application?.name,
          },
        ] as const;
      }),
    );
  }, [activityOf, chief, mateRows, mates]);
  const items = useMemo(() => {
    const facts: WaitingRowFacts = {
      mates: viewMates,
      faceOf: (id) => ({ name: rowName(mateRows, id), ...rowFace(mateRows, id) }),
      crews: crewViews,
      appNames: new Map(apps?.map((app) => [app.id, app.name])),
      sharedAccounts: sharedAccountsOf(needs.items),
    };
    const rank = new Map(order.map((id, index) => [id, index]));
    const rankOf = (item: NeedsYouItem) =>
      ("projectId" in item && item.projectId !== null ? rank.get(item.projectId) : undefined) ??
      order.length + Number(item.kind === "release-failed");
    return needs.items
      .toSorted((left, right) => rankOf(left) - rankOf(right))
      .map((item) => waitingRowOf(item, facts));
  }, [apps, crewViews, mateRows, needs.items, order, viewMates]);
  const count = useMemo(() => needsYouList(items).count, [items]);
  return { items, count: needs.whole ? count : null };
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
    reveal(target);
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
