/**
 * Usage's subscription limits as its page draws them: every connected environment's providers,
 * read as one read. While the page shows them it holds the few Mates the person likely opens
 * (`likelyKept`) connected, all at once and from the moment the menu names them; each card comes with its Mate's answer and keeps its place (`limitsPage`'s
 * `placed`), and the words for nothing wait for the last of them. Once an answer stood the
 * stand-in never comes back.
 */
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentId } from "@t3tools/contracts";
import { limitsPage, limitsReadOf, type LimitsPresentation } from "@t3tools/shared/usageLimits";
import { useContext, useEffect, useRef, useState } from "react";

import { environmentPresentations } from "../state/presentation";
import { useAccountEnvironments } from "./accountEnvironments";
import { useTabShown } from "./browserSignals";
import { likelyKept, type AheadConversation } from "./conversationsAhead.logic";
import { useMatesOpened } from "./matesOpened";
import { openableMates } from "./openableMates";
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

/** The longest one Mate's limits are waited for: its connection and its answer. */
const MATE_DEADLINE_MS = 10_000;

/**
 * Holds the likely Mates connected while their limits are shown. `missed` are those that gave
 * nothing within their time: let go, and read once something else connects them.
 */
function useLimitsMates(showing: boolean) {
  const registry = useContext(RegistryContext);
  const environments = useAccountEnvironments();
  const shown = useTabShown();
  const opened = useMatesOpened();
  const mates = useAtomValue(openableMates(opened.join(",")));
  const [kept, setKept] = useState<ReadonlyArray<AheadConversation>>([]);
  const likely = likelyKept(kept, mates, opened);
  const keys = likely.map(({ key }) => key).join("\n");
  if (keys !== kept.map(({ key }) => key).join("\n")) setKept(likely);
  const ids = likely.flatMap(({ key }) => parseScopedThreadKey(key)?.environmentId ?? []);
  const [missed, setMissed] = useState<ReadonlySet<EnvironmentId>>(new Set());
  const held = useRef(new Map<EnvironmentId, () => void>());
  const wanted = showing && shown && environments !== null ? ids.join("\n") : "";
  useEffect(() => {
    if (environments === null) return;
    const now = new Set(wanted === "" ? [] : (wanted.split("\n") as EnvironmentId[]));
    for (const [id, end] of held.current)
      if (!now.has(id)) {
        held.current.delete(id);
        end();
      }
    for (const id of now) {
      if (held.current.has(id)) continue;
      const letGo = environments.holdAhead(id);
      const deadline = window.setTimeout(() => {
        const read = registry.get(environmentPresentations.presentationsAtom).get(id);
        if (read !== undefined && limitsReadOf(read) === "read") return;
        letGo();
        setMissed((before) => new Set([...before, id]));
      }, MATE_DEADLINE_MS);
      held.current.set(id, () => {
        window.clearTimeout(deadline);
        letGo();
        setMissed((before) => new Set([...before].filter((other) => other !== id)));
      });
    }
  }, [environments, registry, wanted]);
  useEffect(() => {
    const holds = held.current;
    return () => {
      for (const end of holds.values()) end();
      holds.clear();
    };
  }, [environments]);
  return { ids, missed };
}

export function useUsageLimits({
  showing,
  identities,
  listed,
  environmentIds,
}: {
  /** The page shows the limits: its Mates are held, and none otherwise. */
  readonly showing: boolean;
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
  const { ids: held, missed } = useLimitsMates(showing);
  for (const id of held) {
    const known = available.get(id);
    if (missed.has(id)) {
      if (known === undefined || limitsReadOf(known) === "reading")
        presentations.set(id, unknown(id, "offline"));
    } else if (known === undefined) presentations.set(id, unknown(id, "connecting"));
  }
  const menuRead = useAtomValue(shownHqNavigationAtom).read === "read";
  const [placed, setPlaced] = useState<readonly string[]>([]);
  const [answered, setAnswered] = useState(false);
  const page = limitsPage({
    listed,
    starting: !menuRead || !showing,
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
