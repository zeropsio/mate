/**
 * One application's places and its next release, read through the same data-layer hooks the
 * overview reads every application with, for one: the Mates' listing, the inventory's groups, the
 * application's flow, the platform's deployments — joined into its row (`useProjectsPageRows`) and
 * said by the overview card's own place line.
 */
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import type { GroupFlow } from "@t3tools/client-runtime/zerops";
import { useMemo } from "react";

import { useProjectOrderOptions } from "~/zerops/projectOrderPreference";
import {
  useCompactProjectFlows,
  useStopDeploymentsShown,
  type ZeropsProjectFlow,
} from "~/zerops/projectFlows";
import { useProjectsInventory } from "~/zerops/projectsInventory";
import { useProjectsPageRows } from "../projects/projectsPageRows";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { cardReady, type PlaceLine } from "../projects/projectCard.logic";
import { useReleaseOffer } from "../ZeropsReleaseVerb";
import { applicationPlaceFacts, applicationStage } from "./applicationPlaces.logic";
import type { NextReleaseInput } from "./NextRelease";
import { nextReleaseView } from "./NextRelease.logic";
import { usePlaceLines } from "./usePlaceLines";

const NO_LINES: ReadonlyMap<string, string | undefined> = new Map();

interface ApplicationPlaces {
  /** The application's name; `undefined` while unread (a crumb waits for it, never its id). */
  readonly groupName: string | undefined;
  /** Production first, then each stage: each a `PlaceLine`'s `line`. Empty while unread. */
  readonly places: ReadonlyArray<PlaceLine>;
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

/** The application's place verdicts before addresses and release actions are added to their lines. */
export function useApplicationPlaceRead(groupId: string) {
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
  const facts = useMemo(
    () => (entry === undefined ? undefined : applicationPlaceFacts({ entry, read, deployments })),
    [entry, read, deployments],
  );
  const groupKnown = flows.knownGroups.has(groupId);
  const groupRead: ApplicationPlaces["groupRead"] = groupKnown
    ? entry !== undefined || inventory.undrawn.includes(groupId)
      ? "known"
      : "reading"
    : flows.groupsRead || flows.readFailure !== undefined
      ? "unavailable"
      : "reading";
  return { groupName: entry?.group.name, flow: read, groupFlow: entry?.flow, groupRead, facts };
}

/** `useApplicationPlaces(groupId)` → `{ groupName, places, next, flow, groupFlow }`; see `ApplicationPlaces`. */
export function useApplicationPlaces(groupId: string): ApplicationPlaces {
  const { facts, flow, groupFlow, groupName, groupRead } = useApplicationPlaceRead(groupId);
  const release = useReleaseOffer(groupId);
  const lines = usePlaceLines(groupFlow, facts);
  const places = useMemo(
    () => [
      ...lines.filter((line) => line.kind === "production"),
      ...lines.filter((line) => line.kind === "stage"),
    ],
    [lines],
  );
  const ready = groupFlow === undefined ? undefined : cardReady(groupFlow);
  const onStage = applicationStage(flow)?.runsRelease;
  const next: NextReleaseInput | null =
    nextReleaseView({ release, ready, onStage }).kind === "none"
      ? null
      : { release, ready, onStage };
  return {
    groupName,
    places,
    productionSince: facts?.productionSince,
    groupRead,
    next,
    flow,
    groupFlow,
  };
}
