/**
 * Tells a creation's maker whom HQ let into the new project beyond what its dialog showed, while the
 * creation runs. HQ decides who reaches it from Zerops as it starts (`mate-hq spec/structure.md`,
 * Who reaches a new project); the dialog's list is a reading that may be older, or not yet made.
 * A dialog that draws no people (automated Mates, Put live) promised nothing, so it names nobody.
 */
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { placeCreations } from "@t3tools/client-runtime/data";
import { mateMemberName } from "@t3tools/client-runtime/zerops/mateAccess";
import type { ProjectPeopleView } from "@t3tools/client-runtime/zerops/projectPeople";
import { Atom, type AtomRegistry } from "effect/reactivity";
import { useContext, useEffect } from "react";

import { noticeDoor } from "../lib/notices";
import { hqNavigationAtom } from "../state/zerops";
import { givenBeyond, levelsShown, type AccessShown } from "./accessGiven.logic";
import { useMergingMembers } from "./useAppMergers";

/** A creation dialog's people on screen, and the app it creates in (`null` for a new one). */
interface DrawnAccess {
  readonly groupId: string | null;
  readonly view: ProjectPeopleView;
}
/** The people of the creation dialogs on screen, one entry per list drawn, the newest last. */
const drawnAtom = Atom.make<ReadonlyArray<DrawnAccess>>([]).pipe(Atom.keepAlive);
/** What each creation pressed here showed, by its birth's or operation's id, until it is compared. */
const pressedAtom = Atom.make<ReadonlyMap<string, AccessShown>>(new Map()).pipe(Atom.keepAlive);

/** A creation dialog's people as drawn now, for the press to keep. */
export function useDrawnAccess(groupId: string | null, view: ProjectPeopleView): void {
  const registry = useContext(RegistryContext);
  useEffect(() => {
    const drawn = { groupId, view };
    registry.set(drawnAtom, [...registry.get(drawnAtom), drawn]);
    return () =>
      registry.set(
        drawnAtom,
        registry.get(drawnAtom).filter((other) => other !== drawn),
      );
  }, [groupId, registry, view]);
}

/** What the app's creation dialog shows of who opens the project; `null` where it draws no people. */
export function accessShownNow(
  registry: AtomRegistry.AtomRegistry,
  groupId: string | null,
  creation: Pick<AccessShown, "name" | "maker">,
): AccessShown | null {
  const drawn = registry.get(drawnAtom).findLast((other) => other.groupId === groupId);
  return drawn === undefined ? null : { ...creation, levels: levelsShown(drawn.view) };
}

/** Keeps what a press showed until HQ says whom it let in; a retry with no dialog keeps the first. */
export function keepAccessShown(
  registry: AtomRegistry.AtomRegistry,
  id: string,
  shown: AccessShown | null,
): void {
  if (shown !== null) registry.set(pressedAtom, new Map(registry.get(pressedAtom)).set(id, shown));
}

/** A creation asked for again under another id shows its maker the same people. */
export function carryAccessShown(
  registry: AtomRegistry.AtomRegistry,
  from: string,
  to: string,
): void {
  keepAccessShown(registry, to, registry.get(pressedAtom).get(from) ?? null);
}

/** The first creation pressed here whose people HQ has settled. */
const settledAtom = Atom.make((get) => {
  const pressed = get(pressedAtom);
  if (pressed.size === 0) return null;
  for (const app of get(hqNavigationAtom).structure?.apps ?? []) {
    for (const { id, operation } of app.births ?? []) {
      const shown = pressed.get(id);
      if (shown !== undefined && operation.access !== undefined)
        return { id, shown, given: operation.access };
    }
    for (const { operation } of placeCreations(app)) {
      const shown = pressed.get(operation.id);
      if (shown !== undefined && operation.access !== undefined)
        return { id: operation.id, shown, given: operation.access };
    }
  }
  return null;
}).pipe(Atom.withLabel("zerops:access-given"));

/** Says it once per creation, on whatever screen its maker is by then. */
export function useAccessGivenNotice(): void {
  const registry = useContext(RegistryContext);
  const settled = useAtomValue(settledAtom);
  const { fact, members, refused, status } = useMergingMembers(settled !== null);
  const named = fact.kind === "known" || refused || status === "failed";
  useEffect(() => {
    if (settled === null || !named) return;
    const title = givenBeyond(settled.shown, settled.given, (clientUserId) => {
      const member = members.find(({ id }) => id === clientUserId);
      return member === undefined ? undefined : mateMemberName(member);
    });
    const left = new Map(registry.get(pressedAtom));
    left.delete(settled.id);
    registry.set(pressedAtom, left);
    if (title !== null) noticeDoor.add({ type: "info", title, timeout: 0 });
  }, [members, named, registry, settled]);
}
