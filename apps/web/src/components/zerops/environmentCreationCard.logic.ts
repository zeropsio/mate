import { hqOperationOf, type Projection } from "@t3tools/client-runtime/data";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import type { EnvironmentSetUp } from "~/zerops/setUpEnvironment";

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

/** The failed Add can reopen its form. HQ's waiting operation keeps its Continue instead. */
export function creationStartAgain(
  operation: HqOperation,
  requestedName: string | undefined,
): EnvironmentSetUp["role"] | undefined {
  if (requestedName === undefined || hqOperationOf(operation, "environment").kind !== "failed")
    return undefined;
  if (operation.tier === "stage") return "stage";
  if (operation.tier === "production") return "prod";
  return undefined;
}
