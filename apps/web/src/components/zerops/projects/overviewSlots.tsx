import { stageCoversRelease } from "@t3tools/client-runtime/data";
/**
 * What the overview's cards are handed from the page's reads: each project's places' lines
 * (`placeLine`, the answer the menu's chips draw too), production's rarer verbs for the card's ···,
 * and a project's changes.
 */
import type { ZeropsProjectFlow } from "~/zerops/projectFlows";
import { formatRunClock, rollBackTarget } from "@t3tools/client-runtime/zerops";
import type { PlaceLineRead } from "@t3tools/client-runtime/data/projections/place";

import { useClientSettings } from "~/hooks/useSettings";
import { formatUpcomingTimestamp } from "~/timestampFormat";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { MateOffMark } from "../MateOffMark";
import { SidebarMateAge } from "../SidebarMateAge";
import type { MateRowSlot } from "../SidebarMateRow.logic";
import type { PlaceItem } from "~/components/zerops/system/placeItem";
import type { CardProductionVerbs } from "./CardGroupMenu";
import { historyOffered, placeLines, releaseProductionRuns } from "./projectCard.logic";
import type { ProjectsFlowGroup } from "./ZeropsProjectsFlow";

export function useOverviewSlots<T extends PlaceItem>(input: {
  readonly flows: ReadonlyMap<string, ZeropsProjectFlow>;
  /** Each application's places' lines, by application id (`placeLine`). */
  readonly placeLines: ReadonlyMap<string, PlaceLineRead>;
}) {
  const { flows, placeLines: lines } = input;

  /** Whether the main-following Stage runs every change a release would carry, or `undefined` if unknown. */
  const stageOf = (entry: ProjectsFlowGroup<T>) =>
    stageCoversRelease(flows.get(entry.group.groupId));

  const cardPlaces = (entry: ProjectsFlowGroup<T>) => ({
    lines: lines.get(entry.group.groupId),
    read: flows.get(entry.group.groupId),
    releaseOnStage: stageOf(entry),
  });

  /** Production is down, or its last release failed, as its card's line says it. */
  const productionBroken = (entry: ProjectsFlowGroup<T>): boolean => {
    const line = placeLines({ flow: entry.flow, ...cardPlaces(entry) }).find(
      (place) => place.kind === "production",
    );
    return line?.dot === "failed" || line?.dot === "down";
  };

  /**
   * What production's rarer verbs need on its card's ···: its place, the release it would roll
   * back to while it runs well, and whether it has a history to open — `undefined` with no
   * production to speak of.
   */
  const productionVerbs = (entry: ProjectsFlowGroup<T>): CardProductionVerbs | undefined => {
    const { production } = entry.flow;
    if (!("stop" in production) || production.stop.git !== undefined) return undefined;
    const read = flows.get(entry.group.groupId);
    const releases = read?.releasesRead === "answered" ? read.releases : [];
    return {
      projectId: production.stop.id,
      rollBack: productionBroken(entry) ? undefined : rollBackTarget(releases),
      history: historyOffered({
        releases: releases.length,
        runs:
          releaseProductionRuns(
            releases,
            production.kind === "releasing" ? production.tag : undefined,
          ) !== undefined,
      }),
      runs: production.stop.version !== undefined || production.stop.state === "deployed",
    };
  };

  return {
    cardPlaces,
    productionBroken,
    productionVerbs,
  };
}

/** A working Mate's clock, a step a second (R6). */
function CardClock({ since }: { readonly since: string }) {
  const nowMs = useSecondsNowMs(true);
  return <>{formatRunClock(nowMs - Date.parse(since))}</>;
}

/**
 * The right of a Mate's name on a card, as its menu row says it: when it last did something, the
 * run's clock while it works, or when it picks up again after a usage limit.
 */
export function CardMateSlot({
  slot,
  at,
}: {
  readonly slot: MateRowSlot;
  readonly at: string | undefined;
}) {
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  switch (slot.kind) {
    case "none":
      return null;
    case "clock":
      return <CardClock since={slot.since} />;
    case "paused":
      return <>{formatUpcomingTimestamp(slot.until, timestampFormat)}</>;
    case "off":
      return <MateOffMark at={at} off={slot.off} />;
    case "age":
      return <SidebarMateAge at={at} />;
  }
}
