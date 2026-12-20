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
 * Whether a setup has a card of its own: never while a Stage or Production is being created where
 * its row is drawn, which is then its one place, and its line opens the details (Karel, 12-20
 * 10:55). A deploy key, a stopped or a failed setup keeps its card with its presses.
 */
export function setupCardShown(
  operation: { readonly kind: string },
  standing: { readonly kind: string },
  onRow: boolean,
): boolean {
  if (standing.kind === "none") return false;
  return !(standing.kind === "going" && operation.kind === "environment" && onRow);
}

/**
 * A stopped or failed setup, where its rows are drawn, says itself in one line and opens its card
 * in a modal; one going is its row's alone (`setupCardShown`), a deploy key keeps its card.
 */
export function setupOnItsLine(standing: { readonly kind: string }): boolean {
  return standing.kind === "failed" || standing.kind === "waiting";
}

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
