/**
 * A trial to look at, never shipped: what is known of a conversation stands at once — its header
 * and its own composer, from the row HQ holds of it — and its words come into the place held for
 * them. One switch, kept in this browser, turns it on and off.
 */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  DEFAULT_PROVIDER_INTERACTION_MODE,
  DEFAULT_RUNTIME_MODE,
  ProjectId,
  ProviderInstanceId,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { useThreadShell } from "../state/entities";
import { hqMatesAtom } from "../state/zerops";

const SWITCH = "mate:known-at-once";
const CHOICES = "mate:known-at-once:choices";
const listeners = new Set<() => void>();

export function knownAtOnce(): boolean {
  return !window.localStorage.getItem(SWITCH)?.includes("off");
}

export function setKnownAtOnce(on: boolean): void {
  window.localStorage.setItem(SWITCH, on ? "on" : "off");
  for (const listener of listeners) listener();
}

export function useKnownAtOnce(): boolean {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, knownAtOnce);
}

type Choices = Pick<EnvironmentThreadShell, "modelSelection" | "runtimeMode" | "interactionMode">;

const choicesKept = (): Record<string, Choices> => {
  try {
    return JSON.parse(window.localStorage.getItem(CHOICES) ?? "{}") as Record<string, Choices>;
  } catch {
    return {};
  }
};

/** The conversation's row as HQ holds it, drawn as the Mate's own until that one comes. */
const aheadShell = Atom.family((key: string) =>
  Atom.make((get): EnvironmentThreadShell | null => {
    for (const mate of get(hqMatesAtom)?.mates.values() ?? []) {
      const environmentId = mate.identity?.environmentId;
      const main = mate.main;
      if (environmentId === undefined || !main || `${environmentId}/${main.id}` !== key) continue;
      const choices = choicesKept()[key];
      return {
        environmentId,
        id: main.id,
        projectId: ProjectId.make("ahead"),
        title: main.title,
        modelSelection: choices?.modelSelection ?? {
          instanceId: ProviderInstanceId.make("claudeAgent"),
          model: "",
        },
        runtimeMode: choices?.runtimeMode ?? DEFAULT_RUNTIME_MODE,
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
      } as EnvironmentThreadShell;
    }
    return null;
  }),
);
const NONE = Atom.make<EnvironmentThreadShell | null>(null);

/** The conversation's row: its Mate's, or, in the trial, HQ's until the Mate's comes. */
export function useShownThreadShell(ref: ScopedThreadRef | null): EnvironmentThreadShell | null {
  const own = useThreadShell(ref);
  const on = useKnownAtOnce();
  const ahead = useAtomValue(
    ref === null || !on ? NONE : aheadShell(`${ref.environmentId}/${ref.threadId}`),
  );
  useEffect(() => {
    if (own === null) return;
    const kept = choicesKept();
    kept[`${own.environmentId}/${own.id}`] = {
      modelSelection: own.modelSelection,
      runtimeMode: own.runtimeMode,
      interactionMode: own.interactionMode,
    };
    window.localStorage.setItem(CHOICES, JSON.stringify(kept));
  }, [own]);
  return own ?? ahead;
}

/** Whether an opening still says nothing: its first two seconds, in the trial. */
export function useQuietOpening(opening: boolean): boolean {
  const on = useKnownAtOnce();
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (!opening) return;
    const timer = window.setTimeout(() => setLong(true), 2000);
    return () => window.clearTimeout(timer);
  }, [opening]);
  return on && opening && !long;
}

const KEPT = "mate:known-at-once:kept";

/** What a conversation last showed in a place, drawn there until it is read again. */
export function useKeptAhead<Value>(place: string | undefined, read: Value | null): Value | null {
  const on = useKnownAtOnce();
  const key = place === undefined ? null : `${KEPT}:${place}`;
  const said = read === null ? null : JSON.stringify(read);
  const kept = useMemo(() => {
    const held = key === null ? null : window.localStorage.getItem(key);
    return held === null ? null : (JSON.parse(held) as Value);
  }, [key]);
  useEffect(() => {
    if (key !== null && said !== null) window.localStorage.setItem(key, said);
  }, [key, said]);
  return on && read === null ? kept : null;
}

/** The caret goes into the box as it stands, before the words, until the person presses elsewhere;
 * a touch screen keeps its keyboard shut. */
export function FocusAhead({ onStand }: { readonly onStand: () => void }) {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const until = performance.now() + 1500;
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

const readKept = <Value>(place: string): Value | null => {
  const kept = window.localStorage.getItem(`${KEPT}:${place}`);
  return kept === null ? null : (JSON.parse(kept) as Value);
};

/** A place's height as this window's width drew it last, kept as it changes. */
export function useHeightKept(place: string, reading: boolean) {
  const on = useKnownAtOnce();
  const key = `height:${window.innerWidth < 768 ? "phone" : "wide"}:${place}`;
  const [element, ref] = useState<HTMLElement | null>(null);
  const kept = useMemo(() => readKept<number>(key), [key]);
  useEffect(() => {
    if (reading) return;
    const keep = (height: number) => window.localStorage.setItem(`${KEPT}:${key}`, String(height));
    if (element === null) return keep(0);
    const observer = new ResizeObserver(() => keep(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element, key, reading]);
  return { ref, held: on && reading ? kept : null };
}

/** A card's Board lanes as it drew them last: their names, counts and heights. */
export type LanesKept = Record<string, { readonly count: number; readonly height: number }>;

export const lanesKept = (groupId: string): LanesKept | null =>
  readKept<LanesKept>(`lanes:${groupId}`);

export function keepLane(groupId: string, name: string, count: number, height: number): void {
  const { [name]: _, ...others } = lanesKept(groupId) ?? {};
  const lanes = count === 0 ? others : { ...others, [name]: { count, height } };
  window.localStorage.setItem(`${KEPT}:lanes:${groupId}`, JSON.stringify(lanes));
}
