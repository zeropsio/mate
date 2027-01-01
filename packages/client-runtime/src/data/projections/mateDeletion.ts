/**
 * How a Mate's deletion stands: the one answer the menu's row, the Mate's card and page, its
 * opening and its sign-in waits render. HQ runs the deletion as its operation `mate_deletion`
 * (`mate-hq spec/protocol.md` S13c) and shows it on the project in navigation, to every device and
 * every person who reads the project, until it releases the Mate's records; Zerops' own listing
 * says `DELETING` for a delete HQ did not start (the Zerops GUI's, an API token's).
 *
 * Pure: no network (rule R1).
 *
 * @module data/projections/mateDeletion
 */
import type { HqPlacements } from "../../zerops/hq/placement.ts";
import type { ScopeFreshness } from "../../zerops/scopeFreshness.ts";
import type { ProjectStanding } from "./projects.ts";
import { sameValue } from "./equal.ts";
import type { ProjectStatus } from "../../zerops/platformStatus.ts";
import { PROJECT_GOING_STATUSES } from "../../zerops/mateEnvironments.ts";
import type { HqOperation } from "../../zerops/hq/client.ts";
import type { HqOperationFailure } from "@t3tools/shared/hqOperationFailure";
import type { WaitingWords } from "../../zerops/hq/operationFailure.ts";
import { hqOperationOf } from "./hqOperation.ts";

/** HQ's kind of a Mate's deletion. */
const MATE_DELETION = "mate_deletion";
const APP_DELETION = "app_deletion";

export type MateDeletion =
  /** Nothing deletes it. */
  | { readonly kind: "none" }
  /** HQ's deletion runs, or Zerops deletes its project: it opens nowhere and offers nothing. */
  | { readonly kind: "deleting" }
  /**
   * HQ's deletion `id` stopped open for its maker: it waits for their Continue
   * (`continueBy`, a Zerops user id); `yours` where HQ offers the person reading that Continue.
   */
  | (WaitingWords & {
      readonly kind: "waiting";
      readonly id: string;
      readonly operationKind: typeof MATE_DELETION | typeof APP_DELETION;
      readonly continueBy: string;
      readonly yours: boolean;
      readonly says?: HqOperation["says"];
      readonly endable?: true;
    })
  /**
   * HQ's deletion stopped with a failure: the Mate stands, Delete again. The failure is HQ's as
   * sent, including who stopped it and Zerops' answer where it refused.
   */
  | { readonly kind: "failed"; readonly failure: HqOperationFailure };

export interface MateDeletionEvidence {
  /** The operation HQ's navigation shows on the Mate's project; absent where it shows none. */
  readonly operation: HqOperation | undefined;
  /** Its project's status in the person's Zerops listing; absent where the listing lacks it. */
  readonly status: ProjectStatus | undefined;
}

const NONE: MateDeletion = { kind: "none" };
const DELETING: MateDeletion = { kind: "deleting" };

export function mateDeletionOf(evidence: MateDeletionEvidence): MateDeletion {
  const kind = evidence.operation?.kind === APP_DELETION ? APP_DELETION : MATE_DELETION;
  const deletion = hqOperationOf(evidence.operation, kind);
  // Its wait for its maker's fresh token outlives Zerops deleting the project, as the steps after
  // it (the key's retirement) do.
  if (deletion.kind === "waiting") return { ...deletion, operationKind: kind };
  // Zerops deletes its project, whoever asked: nothing HQ says of it can open it again.
  if (evidence.status !== undefined && PROJECT_GOING_STATUSES.has(evidence.status)) return DELETING;
  // A Mate's deletion ends at no decision of the person's.
  if (deletion.kind === "none" || deletion.kind === "needs") return NONE;
  if (kind === APP_DELETION && deletion.kind === "failed") return NONE;
  if (deletion.kind === "going") return DELETING;
  return { kind: "failed", failure: deletion.failure };
}

/** A Mate's deletion from its project as the listing joins HQ's placement onto it. */
export const mateDeletionOfProject = (project: {
  readonly status: ProjectStatus;
  readonly hq?: { readonly operation?: HqOperation | undefined } | undefined;
}): MateDeletion => mateDeletionOf({ operation: project.hq?.operation, status: project.status });

type OpenDeletion = Extract<MateDeletion, { kind: "deleting" | "waiting" }>;

/** It is on its way off Zerops: it opens nowhere, offers nothing, and nobody signs it in. */
export const mateGoing = (deletion: MateDeletion): deletion is OpenDeletion =>
  deletion.kind === "deleting" || deletion.kind === "waiting";

declare const read: unique symbol;

type Observation =
  | { readonly kind: "none" }
  | { readonly kind: "not-known" }
  | ((OpenDeletion | { readonly kind: "deleted" }) & {
      readonly environmentId: string;
      readonly projectId: string;
      readonly name: string | undefined;
    });

/**
 * The deletion this tab watched of the Mate whose conversation is open: `none` where its records
 * show none, `not-known` where they are not read and none was seen, else the deletion as last seen
 * and `deleted` once HQ released the records that named it.
 */
export type SeenDeletion = {
  [K in Observation["kind"]]: Extract<Observation, { kind: K }> & { readonly [read]: K };
}[Observation["kind"]];

const observed = (state: Observation) => state as SeenDeletion;
const UNSEEN = observed({ kind: "none" });
const UNKNOWN = observed({ kind: "not-known" });

/**
 * HQ shows a deletion on the project only until it releases the Mate's records, and Zerops drops
 * the project from the listing on the way: from then on nothing read names either, and only what
 * was seen before (`held`) tells a deleted Mate from one the person lost access to. It says nothing
 * of a deletion never seen here, and a read that has not answered keeps what was seen.
 */
export function seenDeletion(
  held: SeenDeletion | null,
  now: {
    readonly environmentId: string | null;
    readonly projectId: string | undefined;
    readonly name: string | undefined;
    readonly standing: ProjectStanding;
    readonly placements: HqPlacements | null;
    readonly placementStatus: ScopeFreshness;
  },
): SeenDeletion {
  const { environmentId, placements, standing } = now;
  if (environmentId === null) return UNSEEN;
  const seen =
    held !== null && "environmentId" in held && held.environmentId === environmentId ? held : null;
  const projectId = now.projectId ?? seen?.projectId;
  if (projectId === undefined) return UNKNOWN;
  const placement = placements?.get(projectId);
  const deletion = mateDeletionOf({
    operation: placement?.operation,
    status: standing.kind === "listed" ? standing.project.status : undefined,
  });
  const unread = placement === undefined && (placements === null || !now.placementStatus.complete);
  if (unread && seen !== null) return seen;
  if (mateGoing(deletion)) {
    const next = { ...deletion, environmentId, projectId, name: now.name ?? seen?.name };
    return seen !== null && sameValue(seen, next) ? seen : observed(next);
  }
  if (unread) return UNKNOWN;
  // A deletion that stopped leaves the Mate placed: it is not going any more.
  if (placement !== undefined || seen === null) return UNSEEN;
  if (seen.kind === "deleted") return seen;
  return observed({ kind: "deleted", environmentId, projectId, name: seen.name });
}

/**
 * A deletion stopped for someone else's Continue, in words: whom it waits for, as the member list
 * calls them, where known. The one wording of the row, the card, the conversation and the Stage.
 */
export function mateDeletionWaitingText(name: string | undefined): string {
  return `Deleting stopped: waiting for ${name ?? "the person who started it"}`;
}

/** Why a stopped deletion waits; for someone else, whom (`waitsOn`) and their `name` where read. */
export function mateDeletionWaitLine(
  deletion: Extract<MateDeletion, { kind: "waiting" }>,
  name?: string,
) {
  return deletion.yours
    ? { text: `Deleting stopped: ${deletion.why}` }
    : { text: mateDeletionWaitingText(name), waitsOn: deletion.continueBy };
}
