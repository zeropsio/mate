import { useAtomValue } from "@effect/atom-react";
import {
  matesAttention,
  shownHqAppChangesAtom,
  shownHqNavigationAtom,
  workReference,
  type MateAttentionRead,
  type NeedsYouItem,
} from "@t3tools/client-runtime/data";
import {
  assignCandidateMateTints,
  displayChangeTitle,
  hasMate,
  mateShapeOf,
  projectNameInApp,
} from "@t3tools/client-runtime/zerops";
import { crewRunStanding } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { MATE_SHAPE_OF_TINT } from "@t3tools/shared/brand";
import type { BoardWait } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo } from "react";

import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useMateCrews } from "~/zerops/crew/useCrew";
import { nextWaitingMate, useSidebarReveal } from "~/zerops/sidebarReveal";
import { useMenuRows } from "~/zerops/useMenuRows";
import { useMateRowActivity } from "~/zerops/useMenuMateReadings";
import { useNeedsYou } from "~/zerops/useNeedsYou";
import { useBoardWaits } from "~/zerops/useTaskSourceSettings";
import { useMatesActivity } from "~/zerops/useZeropsAgentActivity";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { useWaitsOnViewer } from "~/zerops/useZeropsMateOwners";
import {
  waitingKindOf,
  waitingProjectId,
  type NeedsYouCounts,
  type WaitingCrewNeed,
  type WaitingItem,
  type WaitingMate,
} from "~/zerops/waiting.logic";

const NO_ATTENTION = Atom.make<Readonly<Record<string, MateAttentionRead>>>({});

/** The activity line under the waits reads working conversations and finished turns. */
export function waitingActivityCounts(input: {
  readonly dayStart: number;
  readonly mates: ReadonlyArray<{
    readonly mine: boolean;
    readonly attention: MateAttentionRead | undefined;
    readonly crewWorking: number;
  }>;
}): NeedsYouCounts {
  let running = 0;
  let doneToday = 0;
  const finishedToday = (at: string) => Date.parse(at) >= input.dayStart;
  for (const { mine, attention, crewWorking } of input.mates) {
    if (!mine) continue;
    running += crewWorking + (attention?.live ? (attention.attention?.working ?? 0) : 0);
    doneToday +=
      attention?.attention?.results.filter((result) => finishedToday(result.completedAt)).length ??
      0;
  }
  return { running, doneToday };
}

/** Give each owner item its web row without changing its membership. */
export function useViewerWaits(options?: { readonly text?: boolean }): {
  readonly items: ReadonlyArray<WaitingItem>;
  readonly count: number;
  readonly counts: NeedsYouCounts;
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
  const changes = useAtomValue(shownHqAppChangesAtom);
  const { items: boardDetails } = useBoardWaits();
  const orgId = useAccountOrgId();
  const attention = useProjection(matesAttention, orgId, NO_ATTENTION);
  const waitsOnViewer = useWaitsOnViewer();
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
                    { overview: crew, current, mine: waitsOnViewer(projectId) },
                    null,
                  ),
          },
        ]),
      ),
    [crews, waitsOnViewer],
  );
  const viewMates = useMemo(() => {
    const tints = assignCandidateMateTints(mates);
    return new Map(
      mates.map((candidate) => {
        const { project, environmentId } = candidate;
        const tint = tints.get(project.id) ?? "slate";
        return [
          project.id,
          {
            place: {
              projectId: project.id,
              name: projectNameInApp(project),
              tint,
              shape: mateShapeOf(project, tint),
              environmentId,
            },
            activity: activityOf(candidate),
            task: project.hq?.mate?.task,
          },
        ] as const;
      }),
    );
  }, [mates, activityOf]);
  const items = useMemo(() => {
    const appById = new Map(apps?.map((app) => [app.id, app]));
    const taskTitles = new Map(
      boardDetails.map(({ appId, key, title }) => [JSON.stringify([appId, key]), title]),
    );
    const rank = new Map(order.map((id, index) => [id, index]));
    const rankOf = (item: NeedsYouItem) =>
      ("projectId" in item && item.projectId !== null ? rank.get(item.projectId) : undefined) ??
      order.length + Number(item.kind === "release");
    return needs.items
      .toSorted((left, right) => rankOf(left) - rankOf(right))
      .map((item): WaitingItem => {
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
            name: "Mate",
            tint: "slate",
            shape: MATE_SHAPE_OF_TINT.slate,
          }),
          kind,
          face: "needs",
        });
        if (item.kind === "mate") {
          const kind = waitingKindOf(item.question);
          const activity = view?.activity?.threadId === item.sourceKey ? view.activity : undefined;
          return {
            key,
            kind,
            mate: {
              ...mate(kind),
              threadId: item.sourceKey,
              text:
                kind === "failed" ? activity?.errorLine : (activity?.question ?? activity?.snippet),
              ...(activity?.asksFor === "start" ? { startQuestion: true as const } : {}),
            },
          };
        }
        if (item.kind === "sign-in") {
          const signIn = mate("sign-in");
          const name = signIn.name;
          const text =
            item.need === "sign-in-again"
              ? `${name}'s coding agent needs you to sign in again.`
              : `${name} needs a sign-in to start.`;
          return { key, kind: "sign-in", mate: { ...signIn, text } };
        }
        if (item.kind === "crew") {
          const crew = crewViews.get(item.projectId);
          const seat = crew?.standing?.seats.find(({ id }) => id === item.handle);
          const need: WaitingCrewNeed =
            item.need === "attention"
              ? { kind: "row", rowId: item.sourceKey, row: item.code }
              : item.need === "ready"
                ? { kind: "ready", taskId: item.sourceKey }
                : { kind: "chat", ...(item.turnId === undefined ? {} : { turnId: item.turnId }) };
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
            },
          };
        }
        if (item.kind === "release" || (item.kind === "board" && item.need === "release-failed")) {
          const summary = app?.releaseOffer?.summary;
          return {
            key,
            kind: "release",
            release: {
              groupId: item.appId,
              name: appName,
              action: item.kind === "release" ? item.action : "failed",
              ahead: summary?.total,
              changeCount: summary?.changeCount,
            },
          };
        }
        const ref = workReference(item.sourceKey);
        if (item.kind === "work" && ref.change !== null) {
          const { repo, number } = ref.change;
          const named = changes[item.appId]?.find(
            (change) => change.repo === repo && change.number === number,
          );
          const title =
            named === undefined ? `Change #${String(number)}` : displayChangeTitle(named);
          const change = {
            groupId: item.appId,
            repository: repo,
            number,
            title,
            ...(item.ask.kind === "ask-mate" ? { ask: true as const } : {}),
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
              ...(named?.standing?.draft != null
                ? { reviewCounts: { drafts: 1, changes: 0 } }
                : {}),
            },
          };
        }
        const taskId = ref.task ?? item.sourceKey;
        const need = item.kind === "work" ? item.ask.kind : item.need;
        const task = view?.task?.id === taskId ? view?.task : undefined;
        const title =
          task?.title ?? taskTitles.get(JSON.stringify([item.appId, item.sourceKey])) ?? "Task";
        const at = item.kind === "work" ? item.ask.since : (item.at ?? "");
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
        return { key, kind: need === "answer" ? "asked" : "held", board };
      });
  }, [apps, boardDetails, changes, crewViews, needs.items, order, viewMates]);
  const counts = useMemo(() => {
    const now = new Date();
    return waitingActivityCounts({
      dayStart: new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(),
      mates: mateIds.map((id) => ({
        mine: waitsOnViewer(id),
        attention: attention[id],
        crewWorking: crewViews.get(id)?.standing?.workingCount ?? 0,
      })),
    });
  }, [attention, crewViews, mateIds, waitsOnViewer]);
  return { items, count: needs.count, counts };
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
      if (event.defaultPrevented || !event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key !== "ArrowDown" || typedIntoField(event.target)) return;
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
