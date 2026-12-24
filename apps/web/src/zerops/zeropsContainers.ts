/**
 * The account's container store (DESIGN §4.5), as the account runtime's post-grant stage holds it:
 * every Mate container's level, every probe of one, and our own restarts and updates. Surfaces
 * read it through `useZeropsContainers`, and verbs tell it what they started through
 * `intendContainer`.
 */
import {
  containerSnapshotOf,
  type ContainerSnapshot,
  type IntentRequest,
  type TargetKey,
} from "@t3tools/client-runtime/zerops/environments";
import { useAtomValue } from "@effect/atom-react";
import { shownMateLinksAtom } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";

import { currentAccountEnvironments } from "./accountEnvironments";

/**
 * Our verb was accepted for this target: its container shows it until a read fact settles it.
 * False when no container took it — no account stage stands, the store holds no such target, or
 * the platform's facts already overrule it — so nothing will say when it is over.
 */
export function intendContainer(key: TargetKey, intent: IntentRequest): boolean {
  return currentAccountEnvironments()?.intend(key, intent) ?? false;
}

/**
 * The container's `/healthz` `initAt`, read just before a restart verb is sent: its intent carries
 * it, so the restart is over when that value moves. Null when nothing could say.
 */
export async function readContainerInitAt(key: TargetKey): Promise<string | null> {
  return (await currentAccountEnvironments()?.initAt(key)) ?? null;
}

/**
 * Every Mate's container by its target, the same while each is the same: a step of a Mate's link
 * that leaves its container as it was is no change here.
 */
const shownContainersAtom = Atom.make((get) => get(shownMateLinksAtom).containers);
const containersAtom = shownContainersAtom.pipe(
  Atom.withEquality<Atom.Type<typeof shownContainersAtom>>(
    (a, b) => a.size === b.size && [...a].every(([key, container]) => b.get(key) === container),
  ),
);
const containerSnapshotAtom = Atom.make((get) => containerSnapshotOf(get(containersAtom)));

/** Every Mate container of the account, as the account's store holds it now. */
export function useZeropsContainers(): ContainerSnapshot {
  return useAtomValue(containerSnapshotAtom);
}
