/** Conversation presses in the sidebar and configuration actions in Mate Settings. */
import { useAtomValue } from "@effect/atom-react";
import { projectNameInApp, readZeropsMembership } from "@t3tools/client-runtime/zerops";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import { createSharer, shareEqual } from "@t3tools/shared/structuralSharing";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import type { MateRowActions, SharedBirthRow } from "./mateRowActions";
import type { ZeropsMenuEntry } from "~/components/zerops/ZeropsProjectMenu";
import { toastManager } from "~/lib/toasts";
import { hqMatesAtom } from "~/state/zerops";
import { useUiStateStore } from "~/uiStateStore";

import { useStopConversation } from "~/zerops/conversationStop";
import type { ZeropsAgentActivity } from "~/zerops/agentActivity";
import { useMateActions } from "./useMateActions";
import { useMutedMates } from "~/zerops/mutedMates";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";
import { useZeropsContainers } from "~/zerops/zeropsContainers";
import { sharedBirthPresentation } from "~/zerops/sharedBirths";

/** What a Mate's menu reads of HQ's word of it (`MateLiveView`): its environment, its main chat. */
interface MenuTold {
  readonly identity?: { readonly environmentId: EnvironmentId } | undefined;
  readonly main?:
    | {
        readonly id: ThreadId;
        readonly latestTurn: { readonly completedAt: string | null } | null;
      }
    | null
    | undefined;
}

/**
 * HQ's word of each Mate as its menu reads it (`MenuTold`), by project: plain data, so a reading
 * shares with the last (`createSharer`) and the menus stand while no Mate's word of it changed —
 * HQ relays far more of each Mate than a menu reads.
 */
function menuToldOf(
  mates: ReadonlyMap<string, MateLiveView> | undefined,
): Readonly<Record<string, MenuTold>> {
  const told: Record<string, MenuTold> = {};
  for (const [projectId, mate] of mates ?? []) {
    told[projectId] = {
      ...(mate.identity === undefined
        ? {}
        : { identity: { environmentId: mate.identity.environmentId } }),
      ...(mate.main
        ? {
            main: {
              id: mate.main.id,
              latestTurn:
                mate.main.latestTurn === null
                  ? null
                  : { completedAt: mate.main.latestTurn.completedAt },
            },
          }
        : {}),
    };
  }
  return told;
}

/**
 * Where a Mate's menu acts: its environment — its socket's, else the one HQ names — when the
 * chat its row reads last finished, for *Mark as unread*: this page's shell of it, else HQ's word,
 * and the run *Stop* interrupts while that chat works.
 */
export function mateMenuTarget(input: {
  /** Its socket's environment, where this page holds one. */
  readonly environmentId: EnvironmentId | undefined;
  /** HQ's word of it, where HQ holds one. */
  readonly told: MenuTold | undefined;
  readonly activity: ZeropsAgentActivity | undefined;
  /** Each chat's last finished turn as this page's shells hold it, by thread key. */
  readonly completedAt: ReadonlyMap<string, string>;
}): {
  readonly environmentId: EnvironmentId | undefined;
  readonly finished: string | undefined;
  readonly stop:
    | { readonly environmentId: EnvironmentId; readonly input: { readonly threadId: ThreadId } }
    | undefined;
} {
  const { activity, told } = input;
  const environmentId = input.environmentId ?? told?.identity?.environmentId;
  const toldFinished =
    activity !== undefined && told?.main?.id === activity.threadId
      ? (told.main.latestTurn?.completedAt ?? undefined)
      : undefined;
  return {
    environmentId,
    finished:
      activity === undefined
        ? undefined
        : (input.completedAt.get(activity.threadKey) ?? toldFinished),
    stop:
      environmentId === undefined || activity === undefined || activity.face !== "working"
        ? undefined
        : { environmentId, input: { threadId: activity.threadId } },
  };
}

/** A function of a built menu, in what the menu says (`saidOf`). */
const CALLED = Symbol("called through");

function isPlain(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** What a built menu says: its words and which verbs it offers, each function one mark. */
function saidOf(value: unknown): unknown {
  if (typeof value === "function") return CALLED;
  if (Array.isArray(value)) return value.map(saidOf);
  if (isPlain(value))
    return Object.fromEntries(Object.entries(value).map(([key, part]) => [key, saidOf(part)]));
  return value;
}

/** A built menu as its row is handed it: each function calls the latest build's at its place. */
function handedOf(
  value: unknown,
  latest: { current: unknown },
  path: ReadonlyArray<string | number>,
): unknown {
  if (typeof value === "function")
    return (...args: ReadonlyArray<unknown>) => {
      let at = latest.current;
      for (const step of path) at = (at as Record<string | number, unknown>)[step];
      return (at as (...args: ReadonlyArray<unknown>) => unknown)(...args);
    };
  if (Array.isArray(value)) return value.map((part, i) => handedOf(part, latest, [...path, i]));
  if (isPlain(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, part]) => [key, handedOf(part, latest, [...path, key])]),
    );
  return value;
}

/**
 * Keeps each row's actions while its own inputs stand, even when another row's factory changes —
 * and while a menu built anew says the same: the same words, the same verbs offered. The row is
 * handed one object for as long as that holds, its functions calling the latest build's, so the
 * factories every row's menu is built off (who is coming, which write is under way, the server's
 * versions) may change without every row of the menu redrawing for it.
 */
export function createMateMenuReader<A>() {
  const built = new WeakMap<
    ZeropsCandidatePresentation,
    {
      readonly facts: ReadonlyArray<unknown>;
      readonly said: unknown;
      readonly latest: { current: A };
      readonly handed: A;
    }
  >();
  return (
    candidate: ZeropsCandidatePresentation,
    facts: ReadonlyArray<unknown>,
    build: () => A,
  ): A => {
    const held = built.get(candidate);
    if (
      held !== undefined &&
      held.facts.length === facts.length &&
      facts.every((fact, i) => Object.is(fact, held.facts[i]))
    )
      return held.handed;
    const actions = build();
    const said = saidOf(actions);
    if (held !== undefined && shareEqual(held.said, said) === held.said) {
      held.latest.current = actions;
      built.set(candidate, { ...held, facts });
      return held.handed;
    }
    const latest = { current: actions };
    const handed = handedOf(actions, latest, []) as A;
    built.set(candidate, { facts, said, latest, handed });
    return handed;
  };
}

/** Each chat's last finished turn by thread key, the last map kept while it reads the same. */
function createCompletedAtReader(): (
  threads: ReadonlyArray<EnvironmentThreadShell>,
) => ReadonlyMap<string, string> {
  let last: ReadonlyMap<string, string> = new Map();
  return (threads) => {
    const byThread = new Map<string, string>();
    for (const thread of threads) {
      const at = thread.latestTurn?.completedAt;
      if (at !== null && at !== undefined) byThread.set(`${thread.environmentId}:${thread.id}`, at);
    }
    const same =
      byThread.size === last.size && [...byThread].every(([key, at]) => last.get(key) === at);
    if (!same) last = byThread;
    return last;
  };
}

export function useSidebarMateMenus(
  input:
    | {
        /** Every conversation's shell: what *Mark as unread* marks is its last finished turn. */
        readonly threads: ReadonlyArray<EnvironmentThreadShell>;
        readonly settings?: false;
      }
    | { readonly settings: true; readonly threads?: never },
): {
  readonly getMateActions: (
    candidate: ZeropsCandidatePresentation,
    activity: ZeropsAgentActivity | undefined,
    updates?: ReadonlyArray<ZeropsMenuEntry>,
  ) => MateRowActions | undefined;
  readonly dialogs: ReactNode;
  readonly getBirth: (birthId: string) => SharedBirthRow | undefined;
} {
  const { serverVersions, levels } = useZeropsContainers();
  const mateActions = useMateActions({ serverVersions, levels });
  const { muted, toggle } = useMutedMates();
  const markThreadUnread = useUiStateStore((store) => store.markThreadUnread);
  const markThreadVisited = useUiStateStore((store) => store.markThreadVisited);
  const stopConversation = useStopConversation();
  const hq = useAtomValue(hqMatesAtom);
  const [shareTold] = useState(() => createSharer<Readonly<Record<string, MenuTold>>>());
  const told = useMemo(() => shareTold(menuToldOf(hq?.mates)), [hq, shareTold]);
  // A refused write says so once, where it happened is the row's own business.
  useEffect(() => {
    if (mateActions.trouble !== null) {
      toastManager.add({ type: "error", title: mateActions.trouble });
    }
  }, [mateActions.trouble]);

  // Each chat's last finished turn: the same map while no turn finishes, however often a
  // streaming chat's shell changes — every row's menu is built off it.
  const [completedAtOf] = useState(createCompletedAtReader);
  const completedAt = useMemo(
    () => completedAtOf(input.threads ?? []),
    [completedAtOf, input.threads],
  );

  const { actionsFor } = mateActions;
  const [readActions] = useState(() => createMateMenuReader<MateRowActions>());
  // A row's menu stands while its Mate and its activity do: a memoised row redraws only when its
  // own menu changes.
  const getMateActions = useMemo(
    () =>
      (
        candidate: ZeropsCandidatePresentation,
        activity: ZeropsAgentActivity | undefined,
        updates?: ReadonlyArray<ZeropsMenuEntry>,
      ) =>
        readActions(
          candidate,
          [
            activity,
            told[candidate.project.id],
            activity === undefined ? undefined : completedAt.get(activity.threadKey),
            actionsFor,
            stopConversation,
            markThreadUnread,
            markThreadVisited,
            muted,
            toggle,
            updates,
          ],
          () => {
            const menu = actionsFor(candidate, readZeropsMembership(candidate.project), updates);
            if (menu.setupOnly) return { setupOnly: true, muted: false, entries: menu.entries };
            const { environmentId, finished, stop } = mateMenuTarget({
              environmentId: candidate.environmentId,
              told: told[candidate.project.id],
              activity,
              completedAt,
            });
            const name = projectNameInApp(candidate.project);
            return {
              muted: environmentId !== undefined && muted.includes(environmentId),
              toggleMute:
                environmentId === undefined
                  ? undefined
                  : () => {
                      toggle(environmentId);
                    },
              toggleUnread:
                activity === undefined || finished === undefined
                  ? undefined
                  : () => {
                      if (activity.unread)
                        markThreadVisited(activity.threadKey, new Date().toISOString());
                      else markThreadUnread(activity.threadKey, finished);
                    },
              // The one Stop every control sends: the turn and everything it started.
              stop:
                stop === undefined
                  ? undefined
                  : () => {
                      void stopConversation({
                        environmentId: stop.environmentId,
                        threadId: stop.input.threadId,
                        turnId: activity?.turnId ?? null,
                      }).then((answer) => {
                        if (answer.kind === "refused") {
                          toastManager.add({
                            type: "error",
                            title: `Could not stop ${name}`,
                            description: answer.reason,
                          });
                        }
                      });
                    },
              entries: input.settings === true ? menu.entries : [],
              environmentId,
            };
          },
        ),
    [
      actionsFor,
      completedAt,
      stopConversation,
      markThreadUnread,
      markThreadVisited,
      muted,
      readActions,
      toggle,
      told,
      input.settings,
    ],
  );

  const { birthFor } = mateActions;
  const getBirth = useCallback(
    (birthId: string): SharedBirthRow | undefined => {
      const birth = birthFor(birthId);
      if (birth === undefined) return undefined;
      const { row, attention, waitsOnMaker } = sharedBirthPresentation(birth);
      return {
        line: row,
        attention,
        waitsOnMaker,
      };
    },
    [birthFor],
  );
  return { getMateActions, getBirth, dialogs: mateActions.dialogs };
}
