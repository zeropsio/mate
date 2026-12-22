import { useAtomValue } from "@effect/atom-react";
import {
  shownHqNavigationAtom,
  workReference,
  type NeedsYouItem,
} from "@t3tools/client-runtime/data";
import { rowFace, rowName } from "~/zerops/mateRowFallback";
import { hasMate } from "@t3tools/client-runtime/zerops";
import { mateStoppedNamed } from "@t3tools/client-runtime/data/mateStatus";
import {
  crewDigestSeat,
  crewRunStanding,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { workTitleOf } from "@t3tools/client-runtime/zerops/work/workTitle";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { MATE_SHAPE_OF_TINT } from "@t3tools/shared/brand";
import type { BoardWait } from "@t3tools/client-runtime/data";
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
import { needsSignIn } from "@t3tools/client-runtime/zerops/signInWords";
import {
  crewWaitingNeed,
  needsYouList,
  waitingKindOf,
  waitingNextKey,
  waitingProjectId,
  type WaitingItem,
  type WaitingMate,
} from "~/zerops/waiting.logic";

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
    const appById = new Map(apps?.map((app) => [app.id, app]));
    const taskTitles = new Map(
      boardDetails.map(({ appId, key, title }) => [JSON.stringify([appId, key]), title]),
    );
    const rank = new Map(order.map((id, index) => [id, index]));
    const rankOf = (item: NeedsYouItem) =>
      ("projectId" in item && item.projectId !== null ? rank.get(item.projectId) : undefined) ??
      order.length + Number(item.kind === "release-failed");
    const rowOf = (item: NeedsYouItem): WaitingItem => {
      const projectId = "projectId" in item ? item.projectId : null;
      const view = projectId === null ? undefined : viewMates.get(projectId);
      const app = "appId" in item ? appById.get(item.appId) : undefined;
      const appName = app?.name ?? "Project";
      const key =
        "appId" in item
          ? JSON.stringify(["app", item.appId, item.sourceKey])
          : JSON.stringify([
              item.kind,
              projectId,
              item.kind === "crew" ? item.need : null,
              item.sourceKey,
            ]);
      const mate = (kind: WaitingMate["kind"]): WaitingMate => ({
        ...(view?.place ?? {
          projectId: projectId ?? "",
          // Named as its menu row names it, never "Mate", where this list holds no row of it.
          name: projectId === null ? "Mate" : rowName(mateRows, projectId),
          ...rowFace(mateRows, projectId ?? ""),
        }),
        kind,
        face: "needs",
        ...(view?.appName === undefined ? {} : { appName: view.appName }),
      });
      if (item.kind === "mate") {
        const kind = waitingKindOf(item.question);
        const activity = view?.activity?.threadId === item.sourceKey ? view.activity : undefined;
        const asking = mate(kind);
        return {
          key,
          kind,
          mate: {
            ...asking,
            threadId: item.sourceKey,
            ...(kind === "failed"
              ? {
                  text:
                    activity === undefined ? undefined : mateStoppedNamed(activity, asking.name),
                  error: activity?.errorLine,
                }
              : {
                  text: activity?.question ?? activity?.snippet,
                  ...(activity?.subject === undefined ? {} : { subject: activity.subject }),
                }),
            ...(activity?.asksFor === "start" ? { startQuestion: true as const } : {}),
          },
        };
      }
      if (item.kind === "sign-in") {
        const signIn = mate("sign-in");
        const name = signIn.name;
        const text = needsSignIn(name);
        return {
          key,
          kind: "sign-in",
          mate: { ...signIn, text, signInNeed: item.need, appName: view?.appName },
        };
      }
      if (item.kind === "crew") {
        const crew = crewViews.get(item.projectId);
        // In the row's own crew: handles repeat across a Mate's crews.
        const seat =
          crew?.standing == null
            ? undefined
            : crewDigestSeat(crew.standing, item.handle, item.sourceKey);
        const need = crewWaitingNeed(item);
        return {
          key,
          kind: "crew",
          crew: {
            projectId: item.projectId,
            mateName: view?.place.name ?? "Mate",
            environmentId: view?.place.environmentId ?? crew?.environmentId,
            crewmate: {
              handle: item.handle,
              name: seat?.name ?? item.handle,
              tint: seat?.tint ?? "slate",
              shape: seat?.shape ?? MATE_SHAPE_OF_TINT.slate,
              threadId: seat?.threadId ?? null,
            },
            need,
            ...(item.title === undefined ? {} : { title: item.title }),
          },
        };
      }
      if (item.kind === "release-failed")
        return {
          key,
          kind: "release",
          release: { groupId: item.appId, name: appName, tag: item.tag },
        };
      if (item.kind === "release-asked")
        return {
          key,
          kind: "release-asked",
          asked: { groupId: item.appId, name: appName, by: item.by, titles: item.titles },
        };
      const ref = workReference(item.sourceKey);
      if (item.kind === "work" && ref.change !== null) {
        const number = ref.change;
        const title = item.title ?? workTitleOf(number);
        const change = {
          groupId: item.appId,
          appName,
          repository: item.repo,
          number,
          title,
          need: item.ask.kind,
          ...(item.by === undefined ? {} : { askedBy: item.by }),
          ...(item.signIn === true ? { signIn: true as const } : {}),
        };
        if (item.projectId === null) return { key, kind: "work", change };
        return {
          key,
          kind: "change",
          mate: {
            ...mate("change"),
            change,
            text: title,
            threadId: view?.activity?.threadId,
            ...(item.draft === true ? { reviewCounts: { drafts: 1, changes: 0 } } : {}),
          },
        };
      }
      const taskId = ref.task ?? item.sourceKey;
      const need = item.ask.kind;
      const task = view?.task?.id === taskId ? view?.task : undefined;
      const title =
        task?.title ??
        (item.kind === "work" ? item.title : undefined) ??
        taskTitles.get(JSON.stringify([item.appId, item.sourceKey])) ??
        "Task";
      const at = item.ask.since;
      // A task somebody put for the viewer's Mate, still on the Board: who gave it, and Take.
      if (item.kind === "work" && need === "take" && projectId !== null) {
        const { by } = item;
        return {
          key,
          kind: "given",
          mate: {
            ...mate("given"),
            text: item.title ?? title,
            appName: view?.appName ?? appName,
            given: {
              appId: item.appId,
              taskId,
              title: item.title ?? title,
              ...(by === undefined ? {} : { by }),
              ...(item.stopped === true ? { stopped: true as const } : {}),
              ...(item.signIn === true ? { signIn: true as const } : {}),
            },
          },
        };
      }
      // Its Mate replied to a task the viewer took: its conversation, where the reply stands.
      if (need === "mark-done" && projectId !== null)
        return {
          key,
          kind: "replied",
          mate: {
            ...mate("replied"),
            text: item.title ?? title,
            at,
            appName: view?.appName ?? appName,
            reply: view?.activity?.snippet,
            threadId: view?.activity?.threadId,
            boardTask: { appId: item.appId, taskId },
          },
        };
      if (need === "answer" && task != null && view !== undefined) {
        return {
          key,
          kind: "task",
          task: {
            ...view.place,
            taskId,
            title,
            url: task.url,
            askedAt: at,
            ...(task.putBy === undefined ? {} : { put: true as const }),
          },
        };
      }
      const board: BoardWait = { appId: item.appId, appName, taskId, title, at };
      return need === "answer" ? { key, kind: "asked", board } : { key, kind: "held", board, need };
    };
    return needs.items
      .toSorted((left, right) => rankOf(left) - rankOf(right))
      .map((item): WaitingItem => {
        const row = rowOf(item);
        const since =
          item.kind === "work"
            ? item.ask.since
            : item.kind === "release-asked"
              ? item.since
              : item.kind === "mate"
                ? viewMates.get(item.projectId)?.activity?.at
                : undefined;
        return {
          ...row,
          ...("stand" in item && item.stand !== undefined ? { stand: item.stand } : {}),
          ...(since === undefined ? {} : { since }),
        };
      });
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
