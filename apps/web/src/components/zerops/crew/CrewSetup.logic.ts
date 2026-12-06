/**
 * A crew created with its first run: the apply that carries the run's start, following the card
 * and its Draft when one proposed the crew.
 *
 * Pure: no I/O.
 */
import type { CrewCommand, CrewRunFrom } from "@t3tools/contracts";

import type { CrewRunSource } from "./CrewRunDialog.logic";

/**
 * *Create crew* with its first run, following the card and its Draft when they supplied the goal;
 * with no card, from `main`, the Mate's main conversation, which the run reports to as it ends
 * (`crewRunFromMain`), where the server takes it.
 */
export function crewSetupApply(
  source: CrewRunSource | undefined,
  start: Extract<CrewCommand, { readonly _tag: "start" }>,
  main?: CrewRunFrom | undefined,
): Extract<CrewCommand, { readonly _tag: "apply" }> {
  const { _tag, ...options } = start;
  const card =
    source === undefined
      ? main === undefined
        ? {}
        : { from: main }
      : {
          ask: source.key,
          from: source.from,
          ...(source.draft === undefined ? {} : { draft: source.draft }),
        };
  return {
    _tag: "apply",
    start: { ...card, options },
  };
}
