import { readStageCheck, type StageCheck } from "../../../zerops/activity/checkProgress.ts";
import { engineConversationId, type EngineConversationKey } from "../../families/mateEngine.ts";
import type { ProjectionReads } from "../../store.ts";

/**
 * The stage check running on a Draft its conversation's call started, as the Mate relays it live
 * (`checkProgress.ts`); `undefined` while none runs. Several calls of one Draft: its newest.
 */
export function stageCheckOf(
  read: ProjectionReads,
  key: EngineConversationKey & { readonly number: number },
): StageCheck | undefined {
  const gauge = read.fact("mateEngineGauge", engineConversationId(key));
  if (gauge.kind !== "known") return undefined;
  let found: StageCheck | undefined;
  for (const value of Object.values(gauge.value.progress)) {
    const check = readStageCheck(value);
    if (check === undefined || check.number !== key.number) continue;
    if (found === undefined || found.startedAt < check.startedAt) found = check;
  }
  return found;
}
