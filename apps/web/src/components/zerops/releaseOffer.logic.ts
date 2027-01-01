import type { ProjectReleaseRead } from "@t3tools/client-runtime/data";

/**
 * What a page offers of the application's next release, as HQ's one answer says it: while one is on
 * its way (its first Put live included) nothing is offered, refused or noted, so no surface offers a
 * second release or says what one would take.
 */
export function releaseOffered(
  release: Pick<ProjectReleaseRead, "next" | "offered" | "refused" | "says" | "keyless">,
): {
  readonly offered: boolean;
  readonly releasing: boolean;
  readonly inFlight: string | undefined;
  readonly reason: string | undefined;
  readonly note: string | undefined;
  readonly keyless?: true | undefined;
} {
  const word = release.next?.word;
  const releasing = word === "releasing" || word === "first_making";
  const says = releasing ? undefined : (release.says ?? undefined);
  return {
    offered: release.offered && !releasing,
    releasing,
    inFlight: release.next?.inFlight ?? undefined,
    reason: release.refused ? says : undefined,
    note: release.refused ? undefined : says,
    ...(release.keyless === true ? { keyless: true as const } : {}),
  };
}
