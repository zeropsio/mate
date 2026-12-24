/**
 * Usage's subscription limits as its page draws them: every connected environment's providers,
 * read as one read. The page stands in until the Mates the app opens at its start (`aheadStart`)
 * are named; then each card comes with its Mate's answer and keeps its place (`limitsPage`'s
 * `placed`), and the words for nothing wait for the last of them. Once an answer stood the
 * stand-in never comes back.
 */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import { limitsPage, type LimitsPresentation } from "@t3tools/shared/usageLimits";
import { useState } from "react";

import { environmentPresentations } from "../state/presentation";
import { aheadStartAtom } from "./aheadStart";
import type {
  UsageEnvironmentIdentities,
  UsageEnvironmentOwner,
} from "./usageEnvironmentIdentities";

/** Where an account is signed in: a Mate, by the name the left menu gives it. */
export interface LimitsPlace {
  readonly environmentId: EnvironmentId;
  readonly name: string;
  readonly owner: UsageEnvironmentOwner | null;
}

export interface UsageLimitsView {
  readonly page: ReturnType<typeof limitsPage<LimitsPresentation>>;
  /** Where each of these environments is signed in, as the left menu names it. */
  readonly placesOf: (environmentIds: readonly EnvironmentId[]) => readonly LimitsPlace[];
}

/**
 * The Mate and its project, or the environment's own label outside Zerops.
 */
function limitsPlaceName(
  environmentId: EnvironmentId,
  identities: UsageEnvironmentIdentities,
  label: string,
): string {
  const identity = identities.get(environmentId);
  if (!identity) return label;
  return identity.projectName
    ? `${identity.mateName} · ${identity.projectName}`
    : identity.mateName;
}

export function useUsageLimits({
  identities,
  listed,
  environmentIds,
}: {
  readonly identities: UsageEnvironmentIdentities;
  /** The environments are listed whole: none is still to be registered. */
  readonly listed: boolean;
  readonly environmentIds?: ReadonlySet<EnvironmentId> | undefined;
}): UsageLimitsView {
  const available = useAtomValue(environmentPresentations.presentationsAtom);
  const presentations = new Map<EnvironmentId, LimitsPresentation>(
    [...available].filter(([id]) => environmentIds === undefined || environmentIds.has(id)),
  );
  const unknown = (id: EnvironmentId, phase: "offline" | "connecting"): LimitsPresentation => ({
    entry: { target: { label: identities.get(id)?.mateName ?? String(id) } },
    connection: { phase, error: null },
    serverConfig: null,
  });
  for (const id of environmentIds ?? [])
    if (!presentations.has(id)) presentations.set(id, unknown(id, "offline"));
  // The Mates the app opens at its start are on their way until each answered or gave up.
  const start = useAtomValue(aheadStartAtom);
  for (const [id, read] of start.kind === "named" ? start.reads : [])
    if (read === "reading" && !presentations.has(id) && !available.has(id))
      presentations.set(id, unknown(id, "connecting"));
  const [placed, setPlaced] = useState<readonly string[]>([]);
  const [answered, setAnswered] = useState(false);
  const page = limitsPage({
    listed,
    starting: start.kind === "naming",
    presentations,
    placed,
    answered,
  });
  if (page.placed.join("\n") !== placed.join("\n")) setPlaced(page.placed);
  if (!answered && page.state !== "wait") setAnswered(true);
  return {
    page,
    placesOf: (ids) =>
      ids.map((environmentId) => ({
        environmentId,
        name: limitsPlaceName(
          environmentId,
          identities,
          presentations.get(environmentId)?.entry.target.label ?? String(environmentId),
        ),
        owner: identities.get(environmentId)?.owner ?? null,
      })),
  };
}
