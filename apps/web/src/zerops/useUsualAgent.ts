/**
 * The project's usual coding agent, for a sign-in to offer first: the one its other Mates are
 * signed in with, as HQ records them (`usualAgent`). Until HQ has told of them all, or a second and
 * a half has passed, the answer is not settled, so a sign-in never paints its cards in one order
 * and then another.
 */
import { usualAgent } from "@t3tools/client-runtime/data/projections/mate";
import { Atom } from "effect/reactivity";
import { useEffect, useState } from "react";

import { useAccountOrgId, useProjection } from "./ZeropsAccountData";

/** How long a sign-in waits for the answer before it offers the agents in their own order. */
const USUAL_AGENT_WAIT_MS = 1_500;

type UsualAgent = ReturnType<typeof usualAgent.derive>;
const UNREAD = Atom.make<UsualAgent>({ usual: null, settled: false });

export function useUsualAgent(projectId: string | undefined): UsualAgent {
  const orgId = useAccountOrgId();
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), USUAL_AGENT_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [projectId]);
  const { usual, settled } = useProjection(
    usualAgent,
    orgId === null || projectId === undefined ? null : { orgId, projectId },
    UNREAD,
  );
  return { usual, settled: settled || waited || orgId === null || projectId === undefined };
}
