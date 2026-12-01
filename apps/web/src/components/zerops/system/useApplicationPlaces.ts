/**
 * One application's places and its next release, read through the same data-layer hooks the
 * overview reads every application with, for one: the Mates' listing, the inventory's groups, the
 * application's flow, the platform's deployments — joined into its row (`useProjectsPageRows`) and
 * said by `applicationPlaces`, the overview card's own derivation.
 */
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import type { GroupFlow } from "@t3tools/client-runtime/zerops";
import { useMemo } from "react";

import { useNowMs } from "~/zerops/useNowMs";
import { useProjectOrderOptions } from "~/zerops/projectOrderPreference";
import {
  useCompactProjectFlows,
  useStopDeploymentsShown,
  type ZeropsProjectFlow,
} from "~/zerops/projectFlows";
import { useProjectsInventory } from "~/zerops/projectsInventory";
import { useProjectsPageRows } from "../projects/projectsPageRows";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import type { PlaceLine } from "../projects/projectCard.logic";
import { useReleaseOffer } from "../ZeropsReleaseVerb";
import { applicationPlaces } from "./applicationPlaces.logic";
import type { NextReleaseInput } from "./NextRelease";
import { nextReleaseView } from "./NextRelease.logic";

const NO_LINES: ReadonlyMap<string, string | undefined> = new Map();
const NO_PLACES: ReadonlyArray<PlaceLine> = [];

interface ApplicationPlaces {
  /** The application's name; `undefined` while unread (a crumb waits for it, never its id). */
  readonly groupName: string | undefined;
  /** Production first, then each stage: each a `PlaceLine`'s `line`. Empty while unread. */
  readonly places: ReadonlyArray<PlaceLine>;
  /** Production's activation time as its Sites address shows it. */
  readonly productionActivatedAt: string | undefined;
  /** When Production took the version it serves. */
  readonly productionSince: string | undefined;
  /** Whether the account has the app's group, including an app with no members to draw. */
  readonly groupRead: "reading" | "known" | "unavailable";
  /** `NextRelease`'s props; `null` while nothing waits for production (or it is unread). */
  readonly next: NextReleaseInput | null;
  /** The application's flow reads, for what else a page says of it; `undefined` while unread. */
  readonly flow: ZeropsProjectFlow | undefined;
  /** Its flow as the overview's row holds it (its Mates, changes, places); `undefined` while unread. */
  readonly groupFlow: GroupFlow | undefined;
}

/** `useApplicationPlaces(groupId)` → `{ groupName, places, next, flow, groupFlow }`; see `ApplicationPlaces`. */
export function useApplicationPlaces(groupId: string, followClock = true): ApplicationPlaces {
  const { listing } = useZeropsCandidates();
  const candidates = useMemo(() => heldCandidates(listing).rows, [listing]);
  const inventory = useProjectsInventory(candidates, useProjectOrderOptions());
  const groups = useMemo(
    () => inventory.groups.filter(({ group }) => group.groupId === groupId),
    [inventory.groups, groupId],
  );
  const flows = useCompactProjectFlows(useMemo(() => (groupId === "" ? [] : [groupId]), [groupId]));
  const deployments = useStopDeploymentsShown();
  const rows = useProjectsPageRows({ groups, flows, deployments, lines: NO_LINES });
  const entry = rows[0];
  const read = flows.flows.get(groupId);
  const release = useReleaseOffer(groupId, read);
  const nowMs = useNowMs(followClock);
  const said = useMemo(
    () =>
      entry === undefined ? undefined : applicationPlaces({ entry, read, deployments, nowMs }),
    [entry, read, deployments, nowMs],
  );
  const next: NextReleaseInput | null =
    said === undefined ||
    nextReleaseView({ release, ready: said.ready, onStage: said.onStage }).kind === "none"
      ? null
      : { release, ready: said.ready, onStage: said.onStage };
  const groupKnown = flows.knownGroups.has(groupId);
  return {
    groupName: entry?.group.name,
    places: said?.places ?? NO_PLACES,
    productionActivatedAt: said?.productionActivatedAt,
    productionSince: said?.productionSince,
    groupRead: groupKnown
      ? entry !== undefined || inventory.undrawn.includes(groupId)
        ? "known"
        : "reading"
      : flows.groupsRead || flows.readFailure !== undefined
        ? "unavailable"
        : "reading",
    next,
    flow: read,
    groupFlow: entry?.flow,
  };
}
