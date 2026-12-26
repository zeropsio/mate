import type { HqActivityActor } from "@t3tools/shared/hqActivity";

import type { ProjectionReads } from "../../store.ts";
import { zeropsPeople, zeropsViewerId } from "../zeropsPeople.ts";
import { placedMateName } from "./mateName.ts";

/** Who stopped a Mate and when, as its owner reads it (HQ's `stoppedBy`). */
export interface MateStoppedBy {
  /** Its stopper inside a sentence: "you", a name, "itself", "an access token" or "somebody". */
  readonly by: string;
  readonly at: string;
}

/** Undefined where HQ names nobody, and while the members who could name them are unread. */
export function mateStoppedBy(
  read: ProjectionReads,
  key: { readonly orgId: string; readonly projectId: string },
): MateStoppedBy | undefined {
  const parts = read.fact("mateParts", key.projectId);
  const stopped = parts.kind === "known" ? parts.value.stoppedBy : undefined;
  const by = stopped === undefined ? undefined : stopperOf(read, key, stopped.actor);
  return stopped === undefined || by === undefined ? undefined : { by, at: stopped.at };
}

function stopperOf(
  read: ProjectionReads,
  { orgId, projectId }: { readonly orgId: string; readonly projectId: string },
  actor: HqActivityActor,
): string | undefined {
  switch (actor.kind) {
    case "person":
      if (actor.userId === zeropsViewerId(read, orgId)) return "you";
      if (read.fact("organizationMembers", orgId).kind !== "known") return undefined;
      return zeropsPeople(read, orgId).get(actor.userId)?.called ?? "somebody";
    case "mate":
      if (actor.mateProjectId === projectId) return "itself";
      return placedMateName(read, actor.mateProjectId, "")?.name || "another Mate";
    case "token":
      return "an access token";
    case "github":
    case "core":
    case "operator":
      return undefined;
  }
}
