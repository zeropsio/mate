import {
  changeOnStage,
  displayChangeTitle,
  PRODUCTION_OUTSIDE_MATE,
  type GroupFlow,
} from "@t3tools/client-runtime/zerops";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { RECENT_SHOWN } from "../projectAutomation/taskBoard.logic";
import type { ReleaseOffer } from "../ZeropsReleaseVerb";
import type { WorkPhase } from "./work.logic";
import type { WorkBarInput, WorkBarPress } from "./workBar.logic";

export type MergedAction = "put-live" | "release" | "add-stage";

/** Fold the release's contents when at least three rows would be hidden. */
export function mergedList<Row>(phase: WorkPhase<Row>, expanded: boolean) {
  const limit = phase.count - RECENT_SHOWN > 2 ? RECENT_SHOWN : phase.count;
  return {
    rows: expanded ? phase.items : phase.items.slice(0, limit),
    more: Math.max(0, phase.count - limit),
  };
}

/** The picture gives its place to the current merge deploy for the displayed Stage. */
export function mergedStageBuild(
  changes: ReadonlyArray<HqChange> | undefined,
  stage: Parameters<typeof changeOnStage>[1],
): string | undefined {
  if (stage === undefined) return undefined;
  const building = changes?.find(
    (change) => changeOnStage(change, stage, "current-merge")?.kind === "building",
  );
  return building === undefined ? undefined : displayChangeTitle(building);
}

/** Describe the current production and open its next offered step from the fixed footer. */
export function mergedBar(input: {
  readonly production: GroupFlow["production"]["kind"] | "unavailable" | undefined;
  readonly liveTag: string | undefined;
  readonly carriedCount?: number | undefined;
  readonly addable: { readonly stage: boolean; readonly production: boolean };
  readonly release: Pick<ReleaseOffer, "tag" | "offered" | "releasing" | "inFlight"> | undefined;
}): WorkBarInput<MergedAction> {
  const { production, liveTag, release, addable, carriedCount } = input;
  const presses: WorkBarPress<MergedAction>[] = [];
  if (release !== undefined && (release.offered || release.releasing)) {
    const tag = release.inFlight ?? release.tag;
    presses.push({
      id: "release",
      action: "release",
      label: tag === undefined ? "Release…" : `Release ${tag}…`,
      sentence: "Review what will go live in Production.",
    });
  } else if (addable.production) {
    presses.push({
      id: "put-live",
      action: "put-live",
      label: "Put it live…",
      sentence: "Choose how to put this application live for the first time.",
    });
  }
  if (addable.stage) {
    presses.push({ id: "add-stage", action: "add-stage", label: "Add stage", inMenu: true });
  }
  const state =
    production === undefined || production === "unread"
      ? "Reading production…"
      : production === "unavailable"
        ? "Production is unavailable"
        : production === "outside"
          ? PRODUCTION_OUTSIDE_MATE
          : liveTag === undefined
            ? "Not live yet"
            : `Production runs ${liveTag}`;
  return {
    state:
      carriedCount === undefined || release === undefined
        ? state
        : `${state} · ${carriedCount} carried`,
    tone: "quiet",
    presses,
  };
}
