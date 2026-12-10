import {
  appWorkIsReading,
  stageCoversRelease,
  type AppWorkRead,
} from "@t3tools/client-runtime/data";
/**
 * One application's places and its next release, read through the same data-layer hooks the
 * overview reads every application with, for one: the Mates' listing, the inventory's groups, the
 * application's flow (`applicationFlow`) — read into its row (`useProjectsPageRows`) — and its
 * places' lines (`placeLine`), said by the overview card's own place line.
 */
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import type { CanonicalGroup, GroupFlow } from "@t3tools/client-runtime/zerops";
import { useMemo } from "react";

import type { PlaceLineRead } from "@t3tools/client-runtime/data/projections/place";
import { useAtomValue } from "@effect/atom-react";

import { placeLineAtom } from "~/zerops/applicationFlow";
import { useProjectOrderOptions } from "~/zerops/projectOrderPreference";
import { useCompactProjectFlows, type ZeropsProjectFlow } from "~/zerops/projectFlows";
import { useProjectsInventory } from "~/zerops/projectsInventory";
import { useProjectsPageRows } from "~/components/zerops/projects/projectsPageRows";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { cardReady, type PlaceLine } from "~/components/zerops/projects/projectCard.logic";
import { useReleaseOffer, type ReleaseOffer } from "~/components/zerops/ZeropsReleaseVerb";
import { useAppWork } from "~/zerops/useAppWork";
import { usePlacesInOrder } from "~/zerops/usePlacesInOrder";
import type { NextReleaseInput } from "~/components/zerops/system/NextRelease";
import { nextReleaseView } from "~/components/zerops/system/NextRelease.logic";
import { usePlaceLines } from "~/components/zerops/system/usePlaceLines";

const lineId = (line: { readonly projectId: string | undefined }) => line.projectId;
const NO_LINES: ReadonlyMap<string, string | undefined> = new Map();

export interface ApplicationPlaces {
  readonly group: Pick<CanonicalGroup, "groupId" | "name" | "nameSource"> | undefined;
  /** Each Stage, then Production, in the project's one order (`projectPlaces`). Empty while unread. */
  readonly places: ReadonlyArray<PlaceLine>;
  /** Whether the organization's project listing has answered: what it names of Mates is read. */
  readonly listed: boolean;
  /** Each place's chip, failed services and since, and production's chip (`placeLine`). */
  readonly lines: PlaceLineRead;
  /** When Production took the version it serves (its place's line). */
  readonly productionSince: string | undefined;
  /** Whether the account has the app's group, including an app with no members to draw. */
  readonly groupRead: "reading" | "known" | "unavailable";
  /** Why the projects' read failed, where it did: an `unavailable` group may then still exist. */
  readonly readFailure: string | undefined;
  /** `NextRelease`'s props; `null` while nothing waits for production (or it is unread). */
  readonly next: NextReleaseInput | null;
  readonly release: ReleaseOffer;
  /** The application's flow reads, for what else a page says of it; `undefined` while unread. */
  readonly flow: ZeropsProjectFlow | undefined;
  /** Its flow as the overview's row holds it (its Mates, changes, places); `undefined` while unread. */
  readonly groupFlow: GroupFlow | undefined;
  /** HQ's answer on the application's Work; `undefined` while unread. */
  readonly workAnswer: AppWorkRead["answer"];
  readonly workRows: AppWorkRead["rows"];
  readonly workReading: boolean;
}

/** The application's place lines, next release, flow reads and Work rows. */
export function useApplicationPlaces(groupId: string): ApplicationPlaces {
  const { listing } = useZeropsCandidates();
  const held = useMemo(() => heldCandidates(listing), [listing]);
  const candidates = held.rows;
  const listed = held.complete;
  const inventory = useProjectsInventory(candidates, useProjectOrderOptions());
  const groups = useMemo(
    () => inventory.groups.filter(({ group }) => group.groupId === groupId),
    [inventory.groups, groupId],
  );
  const flows = useCompactProjectFlows(useMemo(() => (groupId === "" ? [] : [groupId]), [groupId]));
  const placeLines = useAtomValue(placeLineAtom(groupId));
  const rows = useProjectsPageRows({ groups, flows, lines: NO_LINES });
  const entry = rows[0];
  const read = flows.flows.get(groupId);
  const work = useAppWork(groupId || null);
  const release = useReleaseOffer(groupId, read?.productionRelease);
  const facts = useMemo(() => ({ read, lines: placeLines }), [read, placeLines]);
  const lines = usePlaceLines(entry?.flow, facts);
  const places = usePlacesInOrder(groupId, lines, lineId);
  const ready = entry === undefined ? undefined : cardReady(entry.flow);
  const onStage = stageCoversRelease(read);
  const next: NextReleaseInput | null =
    entry === undefined || nextReleaseView({ release, ready, onStage }).kind === "none"
      ? null
      : { release, ready, onStage };
  const groupKnown = flows.knownGroups.has(groupId);
  return {
    group: entry?.group,
    places,
    listed,
    lines: placeLines,
    productionSince:
      entry !== undefined && "stop" in entry.flow.production
        ? placeLines.places[entry.flow.production.stop.id]?.since
        : undefined,
    groupRead: groupKnown
      ? entry !== undefined || inventory.undrawn.includes(groupId)
        ? "known"
        : "reading"
      : flows.groupsRead || flows.readFailure !== undefined
        ? "unavailable"
        : "reading",
    readFailure: flows.readFailure,
    next,
    release,
    flow: read,
    groupFlow: entry?.flow,
    workAnswer: work.answer,
    workRows: work.rows,
    workReading: appWorkIsReading(work),
  };
}
