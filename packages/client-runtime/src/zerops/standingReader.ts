import type { HqChange } from "@t3tools/shared/hqChanges";

export interface StandingReader {
  readonly mateName: string;
  /**
   * The Mate whose change it is, where the reader knows it: stopped (`matesStopped`), a wait on it
   * says it is stopped, never that it is offline.
   */
  readonly mate?: { readonly id: string; readonly stopped?: true | undefined } | undefined;
  readonly userId?: string | undefined;
  readonly person: (userId: string) => string | undefined;
  /** The platform's picture of somebody `person` names; none where they have none or it is unread. */
  readonly picture?: ((userId: string) => string | null | undefined) | undefined;
  readonly now?: number;
  readonly clock: (iso: string) => string;
  /** Another change of the application, by its number alone. */
  readonly relatedChange?: (
    number: number,
  ) =>
    | { readonly title: string; readonly authorUserId?: HqChange["authorUserId"] | undefined }
    | undefined;
}

export const unnamedStandingReader: StandingReader = {
  mateName: "Its Mate",
  person: () => undefined,
  clock: (iso) => iso,
};

/** Name a past actor only from the user HQ recorded for that event. */
export function changePastActor(
  userId: string | undefined,
  reader: Pick<StandingReader, "userId" | "person">,
): string | undefined {
  if (userId === undefined) return undefined;
  return userId === reader.userId ? "you" : reader.person(userId);
}
