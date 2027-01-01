import type { HqChangeMetadata } from "@t3tools/client-runtime/data";
import { hqRefusalWords } from "@t3tools/client-runtime/zerops/hq";

/** Why a change's sheet has nothing to show; `undefined` while HQ is still being asked. */
export function changeReadReason(read: Exclude<HqChangeMetadata, { kind: "read" }>) {
  if (read.kind === "reading") return undefined;
  if (read.kind === "gone") return hqRefusalWords({ code: "change_not_found", reason: undefined });
  return read.reason.trim() || "No answer right now.";
}
