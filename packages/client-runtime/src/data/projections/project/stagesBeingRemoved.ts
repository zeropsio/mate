import type { ProjectionReads } from "../../store.ts";
import { appEnvironments } from "../appEnvironments.ts";
import { hqOperationOf } from "../hqOperation.ts";

/**
 * The application's Stages HQ removes now, by HQ environment id, each with when HQ accepted its
 * removal (ms since the epoch; `null` where HQ's time does not read): navigation carries a
 * Stage's `stage_removal` on its own environment (mate-hq b66), so its row says *Being removed*
 * on every device. Production's `production_removal` is read alike: its page and its row say the
 * same line while HQ removes it.
 */
export function stagesBeingRemovedOf(
  read: ProjectionReads,
  key: { readonly orgId: string; readonly appId: string },
): Readonly<Record<string, number | null>> {
  const environments = appEnvironments.derive(read, key).environments ?? [];
  return Object.fromEntries(
    environments.flatMap((entry) => {
      const removal = entry.tier === "stage" ? "stage_removal" : "production_removal";
      if (
        (entry.tier !== "stage" && entry.tier !== "production") ||
        hqOperationOf(entry.operation, removal).kind !== "going"
      )
        return [];
      const at =
        entry.operation === undefined ? Number.NaN : Date.parse(entry.operation.acceptedAt);
      return [[entry.id, Number.isNaN(at) ? null : at]];
    }),
  );
}
