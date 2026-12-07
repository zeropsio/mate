/** The signed-in person as a crew's seats and its set-up read them; `null` while signed out. */
import { zeropsAccountDisplay } from "@t3tools/client-runtime/zerops";

import { useViewerCalled } from "~/zerops/useZeropsMateOwners";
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
