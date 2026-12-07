/** The signed-in person as a crew's seats and its set-up read them; `null` while signed out. */
import { zeropsAccountDisplay } from "@t3tools/client-runtime/zerops";
import type { CrewLineUpReader } from "@t3tools/client-runtime/zerops/crew/crewLineUp";

import { useHqProjectPerson, useViewerCalled } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

/** The person, who reviews while no crewmate does. */
export interface CrewReader {
  readonly id: string;
  readonly name: string;
  readonly picture?: string | null | undefined;
}

export function useCrewReader(): CrewReader | null {
  const session = useZeropsSessionOptional();
  const called = useViewerCalled();
  if (session?.status !== "signed-in" || session.user === null) return null;
  const account = zeropsAccountDisplay(session.user, called);
  return {
    id: session.user.id,
    name: account.fullName ?? account.name,
    picture: account.avatarUrl,
  };
}

/**
 * Who reviews in a Mate's crews while no crewmate does: the Mate's own person, as HQ names its
 * owner. The reader in their own Mate, and until HQ has named its owner; a colleague, by name,
 * where the reader only reads along.
 */
export function useCrewReviewer(projectId: string | null | undefined): CrewLineUpReader | null {
  const reader = useCrewReader();
  const owner = useHqProjectPerson(projectId ?? "")?.owner;
  if (reader === null) return null;
  if (owner == null || owner.userId === reader.id)
    return { name: reader.name, picture: reader.picture };
  return { name: owner.called ?? owner.name, picture: owner.avatarUrl ?? null, colleague: true };
}
