import { mateServiceAsks } from "../../../zerops/mateServiceAsks.ts";
import type { ProjectionReads } from "../../store.ts";
import { placedMateName } from "./mateName.ts";

export function serviceAsksOf(read: ProjectionReads, projectId: string) {
  const placement = read.fact("placement", projectId);
  if (placement.kind !== "known" || !placement.value.mate?.serviceAsks?.length) return undefined;
  return mateServiceAsks(
    placement.value.mate,
    placedMateName(read, projectId, "Mate")?.name ?? "Mate",
  );
}
