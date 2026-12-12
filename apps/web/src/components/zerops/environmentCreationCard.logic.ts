import { hqOperationOf, type Projection } from "@t3tools/client-runtime/data";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";

/** The name on this account's original Create request, looked up by the HQ operation's id. */
export const environmentCreationNames: Projection<
  ReadonlyArray<string>,
  Readonly<Record<string, string>>
> = {
  name: "environmentCreationNames",
  keyOf: JSON.stringify,
  equals: sameValue,
  derive: (read, ids) =>
    Object.fromEntries(
      ids.flatMap((id) => {
        const intent = read.operation(id)?.intent;
        const name = intent?.kind === "start-environment" ? intent.start.create?.name : undefined;
        return name === undefined ? [] : [[id, name]];
      }),
    ),
};

/**
 * A failed Add a Stage can reopen its sheet: this account asked it, by its name. HQ's waiting
 * operation keeps its Continue instead, and a production is put live again from its own row.
 */
export function creationStartAgain(operation: HqOperation, requestedName: string | undefined) {
  return (
    requestedName !== undefined &&
    hqOperationOf(operation, "environment").kind === "failed" &&
    operation.tier === "stage"
  );
}
