import { knownWorkState } from "@t3tools/client-runtime/zerops";
import type { HqNavigationMate } from "@t3tools/shared/hqStream";

export function mateTaskWorkState(work: HqNavigationMate["work"]) {
  return work != null && "key" in work ? knownWorkState(work.state) : undefined;
}
