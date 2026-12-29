import type { ExecutionEnvironmentUpdate } from "@t3tools/contracts";
import { operationResult } from "../model.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { updateAvailabilityScope } from "../families/mateUpdate.ts";
import { updateServer } from "../operations/mateUpdate.ts";
import { operationProgress } from "./operation.ts";

export type MateUpdateState =
  | { readonly phase: "idle" | "checking" | "already-current" }
  | { readonly phase: "updating"; readonly to: string }
  /** An Update ended and there was nothing newer to install. */
  | { readonly phase: "nothing-newer" }
  /** What the Update installed. `to` null: only zcp moved (`zcp`), the mate stayed on its version. */
  | { readonly phase: "updated"; readonly to: string | null; readonly zcp?: string }
  | { readonly phase: "failed"; readonly action: "check" | "update"; readonly message: string };
interface MateUpdateRead {
  readonly state: MateUpdateState;
  readonly completedRequestId?: string;
  readonly checked: ExecutionEnvironmentUpdate | null | undefined;
  readonly notice?: string | undefined;
}
export const mateUpdate: Projection<string, MateUpdateRead> = {
  name: "mateUpdate",
  keyOf: (key) => key,
  equals: sameValue,
  derive: (read, environmentId) => {
    const availability = read.fact("mateUpdateAvailability", environmentId);
    const checkStream = read.stream(updateAvailabilityScope(environmentId));
    const request = read.fact("mateUpdateRequest", environmentId);
    const checked = availability.kind === "known" ? availability.value : undefined;
    if (request.kind === "known" && request.value.requestId !== null) {
      const record = read.operation(request.value.requestId);
      if (record?.intent.kind === "mate-update") {
        const progress = read.derived(operationProgress, request.value.requestId);
        if (record.receipt?.acceptance.kind === "refused")
          return {
            checked,
            state: { phase: "failed", action: "update", message: record.receipt.acceptance.reason },
          };
        // The adapter records the versions from the same observation that ends the request.
        if (progress.stage === "done" && record.receipt?.outcome.kind !== "pending") {
          if (progress.outcome === "failed")
            return {
              checked: undefined,
              state: {
                phase: "failed",
                action: "update",
                message:
                  record.receipt?.outcome.kind === "failed"
                    ? record.receipt.outcome.evidence
                    : (("reason" in progress ? progress.reason : undefined) ??
                      "The update did not take."),
              },
            };
          const completed = { checked: undefined, completedRequestId: record.requestId };
          const result = operationResult(record, "mate-update");
          if (result?.alreadyCurrent === true)
            return { ...completed, state: { phase: "nothing-newer" } };
          // Under the loader: what it installed, else what the person confirmed.
          const installed = result?.installed ?? record.intent.targets;
          if (installed !== undefined)
            return {
              ...completed,
              state: {
                phase: "updated",
                to: installed.mate ?? null,
                ...(installed.zcp === undefined ? {} : { zcp: installed.zcp }),
              },
            };
          return {
            ...completed,
            state: {
              phase: "updated",
              to:
                result?.version ??
                updateServer(read, environmentId)?.serverVersion ??
                record.intent.to,
            },
          };
        }
        if (progress.stage === "unsent")
          return {
            checked,
            state: {
              phase: "failed",
              action: "update",
              message: progress.reason ?? "The update could not be sent.",
            },
          };
        return {
          checked: undefined,
          state: { phase: "updating", to: record.intent.to },
          notice:
            progress.stage === "uncertain"
              ? "The update answer was lost. Check the connection again; the update may have started."
              : "Waiting for this Mate to return. Check the connection again.",
        };
      }
    }
    if (["connecting", "baselining"].includes(checkStream.phase))
      return { checked, state: { phase: "checking" } };
    if (checkStream.fault !== null)
      return {
        checked,
        state: { phase: "failed", action: "check", message: checkStream.fault.message },
      };
    return {
      checked,
      state:
        checked !== undefined &&
        (checked === null ||
          (checked.latest !== "" &&
            checked.available !== true &&
            // zcp behind is no update of the mate's, and still one to take.
            checked.zcp?.behind !== true))
          ? { phase: "already-current" }
          : { phase: "idle" },
    };
  },
};
