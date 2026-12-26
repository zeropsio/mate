/**
 * A conversation before its Mate has answered: HQ's row of the Mate names it, so its header and its
 * own composer stand from the press, and its words come into their place. The Mate's own row takes
 * over the moment it is read.
 */
import { mateSignInNeeded } from "@t3tools/client-runtime/zerops/mateSignIn";
import { hqMainChatsAtom } from "../state/zerops";
import { useMateSignIn } from "./useMateSignIn";
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  DEFAULT_PROVIDER_INTERACTION_MODE,
  DEFAULT_RUNTIME_MODE,
  defaultInstanceIdForDriver,
  ProviderDriverKind,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useEffect } from "react";

import { rememberedConversationModel } from "./modelMemory";
import { PROJECT_AHEAD } from "./projectAhead";
import { useThreadShell } from "../state/entities";
import { hqMatesAtom } from "../state/zerops";

const viewNaming = Atom.family((key: string) =>
  Atom.make((get) => {
    for (const mate of get(hqMatesAtom)?.mates.values() ?? [])
      if (mate.main && `${mate.identity?.environmentId}/${mate.main.id}` === key) return mate;
    return null;
  }),
);
// Read apart from the view, so the row is made anew only when what it draws changes.
const mainNamed = Atom.family((key: string) => Atom.make((get) => get(viewNaming(key))?.main));
const agentNamed = Atom.family((key: string) =>
  Atom.make((get) => {
    const mate = get(viewNaming(key));
    const agent = mate?.conversations?.find(
      (row) => String(row.conversationId) === String(mate.main?.id),
    )?.agent;
    return agent?.driver ?? null;
  }),
);

/** The row HQ holds of a conversation, in the shape of the Mate's own. */
export const aheadShell = Atom.family((key: string) =>
  Atom.make((get): EnvironmentThreadShell | null => {
    const main = get(mainNamed(key));
    const environmentId = get(viewNaming(key))?.identity?.environmentId;
    if (!main || environmentId === undefined) return null;
    return {
      environmentId,
      id: main.id,
      projectId: PROJECT_AHEAD,
      title: main.title,
      // As this browser last saw it, else read from the Mate: until then the picker holds its place
      // without a name.
      modelSelection: rememberedConversationModel(key) ?? {
        instanceId: defaultInstanceIdForDriver(
          ProviderDriverKind.make(get(agentNamed(key)) ?? "claudeAgent"),
        ),
        model: "",
      },
      runtimeMode: DEFAULT_RUNTIME_MODE,
      interactionMode: main.interactionMode ?? DEFAULT_PROVIDER_INTERACTION_MODE,
      branch: null,
      worktreePath: null,
      latestTurn: null,
      createdAt: main.updatedAt,
      updatedAt: main.updatedAt,
      archivedAt: null,
      settledOverride: null,
      settledAt: null,
      session: null,
      latestUserMessageAt: main.latestUserMessageAt,
      hasPendingApprovals: false,
      hasPendingUserInput: false,
      hasActionableProposedPlan: false,
    };
  }),
);
const NONE = Atom.make<EnvironmentThreadShell | null>(null);

/** The conversation's row: its Mate's, or HQ's until the Mate's is read. */
export function useShownThreadShell(ref: ScopedThreadRef | null): EnvironmentThreadShell | null {
  const own = useThreadShell(ref);
  const ahead = useAtomValue(
    ref === null || own !== null ? NONE : aheadShell(`${ref.environmentId}/${ref.threadId}`),
  );
  return own ?? ahead;
}

const FOCUS_AHEAD_MS = 1_500;

/**
 * The caret goes into the box as soon as it can be typed into, before the words, unless the person
 * presses elsewhere first; a touch screen keeps its keyboard shut.
 */
export function FocusAhead({ onStand }: { readonly onStand: () => void }) {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const until = performance.now() + FOCUS_AHEAD_MS;
    let frame = 0;
    const stop = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointerdown", stop, true);
    };
    const seek = () => {
      const active = document.activeElement;
      const typing =
        active instanceof HTMLElement &&
        (active.isContentEditable || active.matches("input,textarea"));
      if (typing || performance.now() > until) return stop();
      onStand();
      frame = requestAnimationFrame(seek);
    };
    window.addEventListener("pointerdown", stop, true);
    seek();
    return stop;
  }, [onStand]);
  return null;
}

/**
 * Whether a Mate only waits for its first words: HQ's menu read that it has no main chat, and says
 * its agents need no sign-in.
 */
export function useAwaitsFirstWords(projectId: string): boolean {
  const mate = useAtomValue(hqMainChatsAtom)[projectId];
  const signIn = useMateSignIn(projectId);
  return mate?.none === true && signIn.kind !== "unknown" && !mateSignInNeeded(signIn);
}
