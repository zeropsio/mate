/**
 * The first round of conversations read ahead (`conversationsAhead.logic.ts`, `AheadStart`) by the
 * environment each reads: whatever opens Mates at a load's start says it here, so a page that reads
 * from the Mates the app has open (Usage's limits) knows which are still to come. One per account.
 */
import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentId } from "@t3tools/contracts";
import { Atom, type AtomRegistry } from "effect/reactivity";

import { appAtomRegistry } from "../rpc/atomRegistry";
import type { AheadStart } from "./conversationsAhead.logic";
import { onAccountLifetimeClose } from "./accountLifetime";

export type AheadStartRead =
  | { readonly kind: "naming" }
  | {
      readonly kind: "named";
      readonly reads: ReadonlyMap<EnvironmentId, "reading" | "brought" | "failed">;
    };

const NAMING: AheadStartRead = { kind: "naming" };

export const aheadStartAtom = Atom.keepAlive(Atom.make<AheadStartRead>(NAMING)).pipe(
  Atom.withLabel("zerops:ahead-start"),
);

onAccountLifetimeClose(() => appAtomRegistry.set(aheadStartAtom, NAMING));

/** The round as the reader tells it, by the environment of each conversation. */
export function tellAheadStart(registry: AtomRegistry.AtomRegistry, start: AheadStart): void {
  if (start.kind === "naming") return registry.set(aheadStartAtom, NAMING);
  const reads = new Map<EnvironmentId, "reading" | "brought" | "failed">();
  for (const [key, read] of start.reads) {
    const ref = parseScopedThreadKey(key);
    if (ref !== null) reads.set(ref.environmentId, read);
  }
  registry.set(aheadStartAtom, { kind: "named", reads });
}
