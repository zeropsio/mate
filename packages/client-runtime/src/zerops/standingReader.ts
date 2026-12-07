import type { HqChange } from "@t3tools/shared/hqChanges";

import type { WorkTitleRows } from "./work/workTitle.ts";

export interface StandingReader {
  readonly mateName: string;
  readonly userId?: string | undefined;
  readonly person: (userId: string) => string | undefined;
  readonly clock: (iso: string) => string;
  readonly relatedChange?: (
    repo: string,
    number: number,
  ) =>
    | { readonly title: string; readonly authorUserId?: HqChange["authorUserId"] | undefined }
    | undefined;
  /** The change's application's Work rows (appWork), by which a change is named (`workTitleOf`). */
  readonly workRows?: WorkTitleRows | undefined;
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
