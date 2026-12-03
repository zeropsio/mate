/** Conversation presses in the sidebar and configuration actions in Mate Settings. */
import { useAtomValue } from "@effect/atom-react";
import { projectNameInApp, readZeropsMembership } from "@t3tools/client-runtime/zerops";
import type { EnvironmentId } from "@t3tools/contracts";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import { createSharer, shareEqual } from "@t3tools/shared/structuralSharing";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import type { MateRowActions, SharedBirthRow } from "./mateRowActions";
import type { ZeropsMenuEntry } from "~/components/zerops/ZeropsProjectMenu";
import { toastManager } from "~/lib/toasts";
import { hqMatesAtom } from "~/state/zerops";

import { useStopConversation } from "~/zerops/conversationStop";
import type { ZeropsAgentActivity } from "~/zerops/agentActivity";
import { useMateActions } from "./useMateActions";
import { useMutedMates } from "~/zerops/mutedMates";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";
import { useZeropsContainers } from "~/zerops/zeropsContainers";
import { sharedBirthPresentation } from "~/zerops/sharedBirths";

/** HQ's environment for each Mate, used when this page has no socket for it. */
function menuEnvironmentsOf(
  mates: ReadonlyMap<string, MateLiveView> | undefined,
): Readonly<Record<string, EnvironmentId | undefined>> {
  const environments: Record<string, EnvironmentId> = {};
  for (const [projectId, mate] of mates ?? []) {
    if (mate.identity !== undefined) environments[projectId] = mate.identity.environmentId;
  }
  return environments;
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

export function useSidebarMateMenus(input: { readonly settings?: boolean } = {}): {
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
  const stopConversation = useStopConversation();
  const hq = useAtomValue(hqMatesAtom);
  const [shareEnvironments] = useState(() => createSharer<ReturnType<typeof menuEnvironmentsOf>>());
  const environments = useMemo(
    () => shareEnvironments(menuEnvironmentsOf(hq?.mates)),
    [hq, shareEnvironments],
  );
  // A refused write says so once, where it happened is the row's own business.
  useEffect(() => {
    if (mateActions.trouble !== null) {
      toastManager.add({ type: "error", title: mateActions.trouble });
    }
  }, [mateActions.trouble]);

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
      ) => {
        const environmentId = candidate.environmentId ?? environments[candidate.project.id];
        return readActions(
          candidate,
          [activity, environmentId, actionsFor, stopConversation, muted, toggle, updates],
          () => {
            const menu = actionsFor(candidate, readZeropsMembership(candidate.project), updates);
            if (menu.setupOnly) return { setupOnly: true, muted: false, entries: menu.entries };
            const name = projectNameInApp(candidate.project);
            return {
              muted: environmentId !== undefined && muted.includes(environmentId),
              toggleMute:
                environmentId === undefined
                  ? undefined
                  : () => {
                      toggle(environmentId);
                    },
              // The one Stop every control sends: the turn and everything it started.
              stop:
                environmentId === undefined || activity?.face !== "working"
                  ? undefined
                  : () => {
                      void stopConversation({
                        environmentId,
                        threadId: activity.threadId,
                        turnId: activity.turnId ?? null,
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
        );
      },
    [actionsFor, environments, input.settings, muted, readActions, stopConversation, toggle],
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
