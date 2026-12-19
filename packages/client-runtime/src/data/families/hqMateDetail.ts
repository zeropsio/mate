/**
 * One Mate's `mate:<projectId>` whole as its `mate-detail` scope carries it (mate-hq spec/live.md):
 * what runs for its application, its work inventory and who signs it in. Read only while a screen
 * that draws them demands the Mate (the project page and its change cards, a Mate's conversation);
 * navigation's own `mate:<projectId>` keeps what the menu draws. Its one record's id is the
 * Mate's project id.
 *
 * @module data/families/hqMateDetail
 */
import type { MateHealth } from "@t3tools/contracts";
import type { HqMateStage } from "@t3tools/shared/hqStream";
import * as Option from "effect/Option";

import type { ScopeKey } from "../model.ts";
import type { ProjectionReads } from "../store.ts";
import { decodeMateDetail, type MateInventoryValue, type MatePartsValue } from "./hqNavigation.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

interface HqMateDetailValue {
  readonly parts: MatePartsValue;
  readonly inventory: MateInventoryValue;
  /** Its health as its summary relays it, with whether HQ hears the Mate now; none unsaid. */
  readonly health: { readonly health: MateHealth; readonly live: boolean } | null;
  /** Its stage whole (wire 10); none from an HQ before it, or for a Mate in no application. */
  readonly stage: HqMateStage | null;
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqMateDetail: HqMateDetailValue;
  }
}

const KEY = "mate:";

/** A demand's owner: the Mate's project, and after a slash the application it is placed in. */
const ownerOf = (projectId: string, appId: string | undefined): string =>
  appId === undefined ? projectId : `${projectId}/${appId}`;
const projectOf = (ownerId: string): string => ownerId.split("/")[0]!;

export const hqMateDetailFamily: FamilySpec<"hqMateDetail"> = {
  family: "hqMateDetail",
  authority: "hq",
  // Forgotten at its last release, as an application's deliveries are: a reader finding none reads
  // navigation's `mate:<projectId>`.
  scope: { source: "hq", suffix: "hq-mate-detail", leaving: "removed", demand: "detail" },
  hq: {
    scope: "mate-detail",
    wireScope: (ownerId) => {
      const [projectId, appId] = ownerId.split("/");
      return {
        kind: "mate-detail",
        projectId: projectId!,
        ...(appId === undefined || appId === "" ? {} : { appId }),
      };
    },
    idOf: (key, owner) => {
      if (owner.ownerId === null) return null;
      const projectId = projectOf(owner.ownerId);
      return key === `${KEY}${projectId}` ? projectId : null;
    },
    keyOf: (id) => `${KEY}${id}`,
    decode: (raw) => Option.getOrNull(decodeMateDetail(raw)),
  },
};

/** One Mate's detail scope under the organization's HQ link, for the demand's owner. */
export const hqMateDetailScope = (orgId: string, ownerId: string): ScopeKey =>
  scopeOf(hqMateDetailFamily, orgId, ownerId);

/** What a surface that draws a Mate's runs, inventory or sign-ins demands while it is drawn. */
export const mateDetailDemand = (ownerId: string) => ({ family: "hqMateDetail", ownerId }) as const;

/** The demand owner of a Mate placed in `appId`, or in none. */
export const mateDetailOwner = ownerOf;

/**
 * What runs for a Mate's application: its `mate-detail`'s while a screen holds it and HQ answered,
 * else navigation's while navigation still carries them (before wire 8). Where the reader knows the
 * application the Mate is placed in (`where`), a detail scope HQ answered whole without the Mate's
 * key says it runs nothing. `known: false` while neither is read: not read yet, never none (§5a).
 */
export function mateRunsRead(
  read: ProjectionReads,
  projectId: string,
  where?: { readonly orgId: string; readonly appId: string | undefined },
): { readonly known: false } | { readonly known: true; readonly runs: MatePartsValue["runs"] } {
  const detail = read.fact("hqMateDetail", projectId);
  if (detail.kind === "known") return { known: true, runs: detail.value.parts.runs };
  const parts = read.fact("mateParts", projectId);
  if (parts.kind === "known" && parts.value.runs !== undefined)
    return { known: true, runs: parts.value.runs };
  if (
    where !== undefined &&
    read.coverage(hqMateDetailScope(where.orgId, ownerOf(projectId, where.appId))) === "complete"
  )
    return { known: true, runs: undefined };
  return { known: false };
}

/** A Mate's work inventory, read as `mateRunsRead` reads its runs; `undefined` while unread. */
export function mateInventoryRead(
  read: ProjectionReads,
  projectId: string,
): MateInventoryValue | undefined {
  const detail = read.fact("hqMateDetail", projectId);
  if (detail.kind === "known") return detail.value.inventory;
  const inventory = read.fact("mateInventory", projectId);
  if (inventory.kind !== "known") return undefined;
  return inventory.value;
}

/** The `mate-detail` demand of a Mate where it is placed, as HQ's placement of it says. */
export function placedMateDetailDemand(read: ProjectionReads, projectId: string) {
  // Its placement unread, where it is placed is not known yet: nothing is asked until it is.
  const placement = read.fact("placement", projectId);
  if (placement.kind !== "known") return [];
  return [mateDetailDemand(ownerOf(projectId, placement.value.appId ?? undefined))];
}
