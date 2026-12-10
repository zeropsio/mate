/** The Board's offers, Mate faces and conversation links. */
import { taskWorkKey } from "@t3tools/shared/hqWork";
import {
  boardOffers,
  hqMateOverviewAtom,
  mateTakenTasksAtom,
  type BoardOffers,
} from "@t3tools/client-runtime/data";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  mateTintOf,
  mateMainConversationOf,
  mateShapeOf,
  projectNameInApp,
} from "@t3tools/client-runtime/zerops";
import { findCandidate, heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { EnvironmentId, type ScopedThreadRef, type ThreadId } from "@t3tools/contracts";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { useRouter } from "@tanstack/react-router";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";
import { useCallback, useContext, useMemo } from "react";

import { environmentShell } from "../state/shell";
import { environmentThreadShells } from "../state/threads";
import { hqPlacementsAtom } from "../state/zerops";
import { useRightPanelStore } from "../rightPanelStore";
import { buildThreadRouteParams } from "../threadRoutes";
import { useAccountOrgId, useProjection } from "./accountData";
import { matesWorkingAtom } from "./mateActivityAtoms";
import { useOpenMate } from "./useOpenMate";
import { useZeropsCandidates, useZeropsDetailCandidates } from "./useZeropsCandidates";

const NO_OFFERS = Atom.make<BoardOffers | undefined>(undefined);

function useAppKey(appId: string | null) {
  const orgId = useAccountOrgId();
  return useMemo(
    () => (orgId === null || appId === null ? null : { orgId, appId }),
    [orgId, appId],
  );
}

/** What the person may do on application `appId`'s Board; `undefined` until Zerops is read. */
export function useBoardOffers(appId: string | null): BoardOffers | undefined {
  return useProjection(boardOffers, useAppKey(appId), NO_OFFERS);
}

/** The conversation a task the reader took was taken into, in their Mate's environment. */
export interface TakenTaskConversation {
  readonly environmentId: EnvironmentId;
  readonly conversationId: string;
}

const NO_TAKEN: ReadonlyMap<string, TakenTaskConversation> = new Map();

/**
 * Each task the Board's rows name taken into a Mate (`mates`: those Mates' project ids, sorted and
 * joined by ","), whose conversation one of the Mate's rows this page's own socket holds carries
 * (`mateTakenTasksAtom`), by the task: where its conversation opens. A taken task none carries,
 * or whose Mate this page is not linked to, has none.
 */
export const takenConversationsAtom = Atom.family((mates: string) =>
  Atom.make((get): ReadonlyMap<string, TakenTaskConversation> => {
    const found = new Map<string, TakenTaskConversation>();
    for (const projectId of mates === "" ? [] : mates.split(",")) {
      const at = get(hqMateOverviewAtom(projectId))?.identity?.environmentId;
      if (at === undefined) continue;
      const environmentId = EnvironmentId.make(at);
      for (const carried of get(mateTakenTasksAtom(environmentId)))
        found.set(carried.taskId, {
          environmentId,
          conversationId: carried.conversationId,
        });
    }
    return found.size === 0 ? NO_TAKEN : found;
  }).pipe(
    Atom.withEquality(
      (
        a: ReadonlyMap<string, TakenTaskConversation>,
        b: ReadonlyMap<string, TakenTaskConversation>,
      ) =>
        a.size === b.size &&
        [...a].every(([taskId, at]) => {
          const other = b.get(taskId);
          return (
            other?.environmentId === at.environmentId && other.conversationId === at.conversationId
          );
        }),
    ),
    Atom.withLabel(`zerops:taken-conversations:${mates}`),
  ),
);

const mateMainAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get) =>
    mateMainConversationOf({
      listed: get(environmentShell.threadsListedAtom(environmentId)),
      shellArrived: Option.isSome(get(environmentShell.stateValueAtom(environmentId)).snapshot),
      conversations: get(environmentThreadShells.threadShellsAtom).filter(
        (thread) => thread.environmentId === environmentId,
      ),
    }),
  ).pipe(Atom.withLabel(`mate-main:${environmentId}`)),
);

/** The Mate's main conversation once its list and shell have arrived. */
export function useMateMainConversation(environmentId: EnvironmentId): ThreadId | undefined {
  return useAtomValue(mateMainAtom(environmentId), (found) => found?.main?.id);
}

/** Any Mate's main conversation as it stands at a press, for a press that names its Mate then. */
export function useMateMainConversationOf(): (
  environmentId: EnvironmentId,
) => ThreadId | undefined {
  const registry = useContext(RegistryContext);
  return useCallback(
    (environmentId) => registry.get(mateMainAtom(environmentId))?.main?.id,
    [registry],
  );
}

/**
 * Opens the conversation a task was put from: where this page is linked to its Mate, that
 * conversation; else the Mate, through its door.
 */
export function useOpenTaskConversation() {
  const router = useRouter();
  const { listing } = useZeropsDetailCandidates();
  const openMate = useOpenMate();
  return useCallback(
    (conversation: { readonly mateProjectId: string; readonly conversationId: string }) => {
      const lookup = findCandidate(listing, (row) => row.project.id === conversation.mateProjectId);
      const environmentId = lookup.kind === "found" ? lookup.row.environmentId : undefined;
      if (environmentId === undefined) {
        openMate(lookup.kind === "found" ? lookup.row : { projectId: conversation.mateProjectId });
        return;
      }
      void router.navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(
          scopeThreadRef(environmentId, conversation.conversationId as ThreadId),
        ),
      });
    },
    [listing, openMate, router],
  );
}

/** A Mate's face as the Board draws it: its name, colour and shape. */
export interface BoardFace {
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId | undefined;
}

/**
 * Each Mate the reader's list holds, by its project: its name and face — what the Board names a
 * person's Mate by, and whether a task's chat opens for them.
 */
export function useMateFaces(): ReadonlyMap<string, BoardFace> {
  const { listing } = useZeropsCandidates();
  const rows = useMemo(() => heldCandidates(listing).rows, [listing]);
  return useMemo(() => {
    return new Map(
      rows.map((candidate) => {
        const tint = mateTintOf(candidate.project);
        return [
          candidate.project.id,
          {
            name: projectNameInApp(candidate.project),
            tint,
            shape: mateShapeOf(candidate.project, tint),
          },
        ] as const;
      }),
    );
  }, [rows]);
}

/**
 * Whether each person's Mate that holds one of `tasks` works now, by its project, as the reader's
 * menu draws its face (`matesWorkingAtom`); a Mate the menu does not list (`faces`) is at rest.
 */
export function useMatesWorking(
  tasks: ReadonlyArray<HqAppTask> | null | undefined,
  faces: ReadonlyMap<string, BoardFace>,
): (projectId: string) => boolean {
  const ids = useMemo(
    () =>
      [
        ...new Set(
          (tasks ?? []).flatMap((task) =>
            task.taker?.kind === "person" && faces.has(task.taker.mateProjectId)
              ? [task.taker.mateProjectId]
              : [],
          ),
        ),
      ]
        .sort()
        .join(","),
    [tasks, faces],
  );
  const working = useAtomValue(matesWorkingAtom(ids));
  return useMemo(() => {
    const set = new Set(working.split(","));
    return (projectId) => set.has(projectId);
  }, [working]);
}

/**
 * Opens a task: its sheet beside the conversation `beside` names, as a Draft's row opens its side
 * panel; with none, the task on its project's Board.
 */
export function useOpenAskedTask() {
  const placements = useAtomValue(hqPlacementsAtom);
  const router = useRouter();
  return useCallback(
    (
      task: { readonly taskId: string; readonly beside?: ScopedThreadRef | null | undefined } & (
        | { readonly projectId: string }
        | { readonly appId: string }
      ),
    ) => {
      const appId = "appId" in task ? task.appId : placements?.get(task.projectId)?.appId;
      if (appId == null) return;
      if (task.beside != null) {
        useRightPanelStore
          .getState()
          .openTask(task.beside, { groupId: appId, taskId: task.taskId });
        return;
      }
      void router.navigate({
        to: "/group/$groupId/board",
        params: { groupId: appId },
        search: { work: taskWorkKey(task.taskId) },
      });
    },
    [placements, router],
  );
}
