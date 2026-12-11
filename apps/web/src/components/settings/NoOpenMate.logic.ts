import type { EnvironmentConnectionPhase } from "@t3tools/client-runtime/connection";

import type { ZeropsMateDirectory } from "../../zerops/mateIdentities";

export interface OpenableMate {
  readonly projectId: string;
  readonly name: string;
  readonly project: string | undefined;
  /** Its project's application, whose settings hold its page. */
  readonly groupId: string | undefined;
}

/**
 * What the agents page says while no Mate is open: the Mates whose sign-in waits on the
 * person (`signIns`, `matesWaitingForSignIn`), each the way to its agents; none where none does.
 */
export type MatesWithoutOpenMate =
  | { readonly kind: "finding" }
  | { readonly kind: "connecting" }
  | { readonly kind: "open"; readonly mates: ReadonlyArray<OpenableMate> };

export function matesWithoutOpenMate(input: {
  readonly isReady: boolean;
  readonly phases: ReadonlyArray<EnvironmentConnectionPhase>;
  readonly directory: ZeropsMateDirectory;
  readonly signIns: Readonly<Record<string, true>>;
}): MatesWithoutOpenMate {
  if (!input.isReady) return { kind: "finding" };
  if (input.phases.some((phase) => phase === "connecting" || phase === "reconnecting")) {
    return { kind: "connecting" };
  }
  const mates = new Map<string, OpenableMate>();
  for (const mate of input.directory.values()) {
    if (mate === null || mate.projectId === undefined || mates.has(mate.projectId)) continue;
    if (input.signIns[mate.projectId] !== true) continue;
    mates.set(mate.projectId, {
      projectId: mate.projectId,
      name: mate.name,
      project: mate.project,
      groupId: mate.groupId,
    });
  }
  return {
    kind: "open",
    mates: [...mates.values()].toSorted((left, right) => left.name.localeCompare(right.name)),
  };
}
