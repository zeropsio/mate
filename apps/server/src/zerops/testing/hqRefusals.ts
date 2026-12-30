// @effect-diagnostics nodeBuiltinImport:off -- reads HQ's committed recording.
import * as NodeFS from "node:fs";

import type { TakenTaskAnswer } from "../../engine/ports.ts";
import { takenTaskRefused } from "../ZeropsTakenTasks.ts";

const recorded = JSON.parse(
  NodeFS.readFileSync(
    new URL(
      "../../../../../packages/client-runtime/src/data/__fixtures__/recordings/mate-hq/refusals.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as {
  readonly value: { readonly refusals: Readonly<Record<string, ReadonlyArray<string>>> };
};

/** HQ's 409 for `reason` as the Mate reads it off the wire; its body is a pair HQ's recording holds. */
export const hqConflict = (reason: string): TakenTaskAnswer => {
  if (recorded.value.refusals.conflict?.includes(reason) !== true)
    throw new Error(`HQ refuses nothing with conflict/${reason}`);
  return takenTaskRefused(409, { code: "conflict", reason });
};
