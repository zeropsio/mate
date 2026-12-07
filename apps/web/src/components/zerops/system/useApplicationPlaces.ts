import { stageCoversRelease, type AppWorkRead } from "@t3tools/client-runtime/data";
/**
 * One application's places and its next release, read through the same data-layer hooks the
 * overview reads every application with, for one: the Mates' listing, the inventory's groups, the
 * application's flow, the platform's deployments — joined into its row (`useProjectsPageRows`) and
 * said by the overview card's own place line.
 */
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import type { CanonicalGroup, GroupFlow } from "@t3tools/client-runtime/zerops";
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
import { useReleaseOfferFromWork, type ReleaseOffer } from "../ZeropsReleaseVerb";
import { useAppWork } from "~/zerops/useAppWork";
import type { ProductionChip } from "../SidebarProductionChip.logic";
import { applicationPlaceFacts } from "./applicationPlaces.logic";
import type { NextReleaseInput } from "./NextRelease";
import { nextReleaseView } from "./NextRelease.logic";
import { usePlaceLines } from "./usePlaceLines";

const NO_LINES: ReadonlyMap<string, string | undefined> = new Map();
const NO_CHIPS: ReadonlyMap<string, ProductionChip | undefined> = new Map();
const NO_DOWN: ReadonlyMap<string, ReadonlyArray<string>> = new Map();

export interface ApplicationPlaces {
  readonly group: Pick<CanonicalGroup, "groupId" | "name" | "nameSource"> | undefined;
  /** The application's name; `undefined` while unread (a crumb waits for it, never its id). */
  readonly groupName: string | undefined;
  /** Production first, then each stage: each a `PlaceLine`'s `line`. Empty while unread. */
  readonly places: ReadonlyArray<PlaceLine>;
  /**
   * Public hosts by place, including additional domains on the same service; a place the
   * project listing has not answered for yet is absent: its addresses are still being read.
   */
  readonly addressCounts: ReadonlyMap<string, number>;
  /** Whether the organization's project listing has answered: what it names of Mates is read. */
  readonly listed: boolean;
  /** When Production took the version it serves. */
  readonly productionSince: string | undefined;
  readonly productionChip: ProductionChip | undefined;
  /** Each stage's chip, by its stop's id. */
  readonly stageChips: ReadonlyMap<string, ProductionChip | undefined>;
  /** The services the platform marks failed, by stop id. */
  readonly down: ReadonlyMap<string, ReadonlyArray<string>>;
  /** Whether the account has the app's group, including an app with no members to draw. */
  readonly groupRead: "reading" | "known" | "unavailable";
  /** `NextRelease`'s props; `null` while nothing waits for production (or it is unread). */
  readonly next: NextReleaseInput | null;
  readonly release: ReleaseOffer;
  /** The application's flow reads, for what else a page says of it; `undefined` while unread. */
  readonly flow: ZeropsProjectFlow | undefined;
  /** Its flow as the overview's row holds it (its Mates, changes, places); `undefined` while unread. */
  readonly groupFlow: GroupFlow | undefined;
  readonly workRows: AppWorkRead["rows"];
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
  const deployments = useStopDeploymentsShown();
  const rows = useProjectsPageRows({ groups, flows, deployments, lines: NO_LINES });
  const entry = rows[0];
  const read = flows.flows.get(groupId);
  const work = useAppWork(groupId || null);
  const release = useReleaseOfferFromWork(groupId, work, read?.productionRelease);
  const facts = useMemo(
    () => (entry === undefined ? undefined : applicationPlaceFacts({ entry, read, deployments })),
    [entry, read, deployments],
  );
  const lines = usePlaceLines(entry?.flow, facts);
  const places = useMemo(
    () => [
      ...lines.filter((line) => line.kind === "production"),
      ...lines.filter((line) => line.kind === "stage"),
    ],
    [lines],
  );
  const addressCounts = useMemo(
    () =>
      new Map(
        Array.from(entry?.stops ?? []).flatMap(([id, stop]) =>
          stop.item === undefined && !listed
            ? []
            : [[id, new Set(stop.item?.routes?.map(({ host }) => host)).size] as const],
        ),
      ),
    [entry, listed],
  );
  const ready = entry === undefined ? undefined : cardReady(entry.flow);
  const onStage = stageCoversRelease(read);
  const next: NextReleaseInput | null =
    entry === undefined || nextReleaseView({ release, ready, onStage }).kind === "none"
      ? null
      : { release, ready, onStage };
  const groupKnown = flows.knownGroups.has(groupId);
  return {
    group: entry?.group,
    groupName: entry?.group.name,
    places,
    addressCounts,
    listed,
    productionSince: facts?.productionSince,
    productionChip: facts?.chip,
    stageChips: facts?.stageChips ?? NO_CHIPS,
    down: facts?.down ?? NO_DOWN,
    groupRead: groupKnown
      ? entry !== undefined || inventory.undrawn.includes(groupId)
        ? "known"
        : "reading"
      : flows.groupsRead || flows.readFailure !== undefined
        ? "unavailable"
        : "reading",
    next,
    release,
    flow: read,
    groupFlow: entry?.flow,
    workRows: work.rows,
  };
}
