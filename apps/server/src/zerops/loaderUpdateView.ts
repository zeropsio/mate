/**
 * The Mate's update line read from the release loader's `state.json` (design section 21, C2) in
 * place of `zcp mate status`: under the loader zcp no longer decides versions, the loader's record
 * does, and the server reads it from the file the loader writes.
 */
import type { ExecutionEnvironmentUpdate } from "@t3tools/contracts";

import type { LoaderState } from "./loaderState.ts";
import type { MateStatusResult } from "./zeropsMateUpdateParse.ts";

/** The requests a person waits on: their receipts settle the page. */
const ATTENDED = new Set(["update", "restart"]);
/** The receipts the descriptor carries, newest last. */
export const LOADER_RECEIPTS = 10;

/** When the loader never asked yet: the update line still needs a moment it was read. */
const NEVER_ASKED = "1970-01-01T00:00:00.000Z";

export const loaderView = (
  state: LoaderState,
): NonNullable<ExecutionEnvironmentUpdate["loader"]> => ({
  phase: state.phase,
  policy: state.policy,
  enabled: state.enabled,
  ...(state.lastAsk === undefined ? {} : { lastAsk: state.lastAsk }),
  waiting: { ...state.waiting },
  ...(Object.keys(state.failed).length === 0
    ? {}
    : {
        failed: Object.fromEntries(
          Object.entries(state.failed).map(([component, mark]) => [component, { ...mark }]),
        ),
      }),
  requests: state.requests
    .filter((request) => ATTENDED.has(request.kind))
    .filter(
      (request, index, attended) => !request.done || index >= attended.length - LOADER_RECEIPTS,
    )
    .map((request) => ({
      id: request.id,
      kind: request.kind,
      targets: [...request.targets],
      done: request.done,
      resolved: { ...request.resolved },
      result: request.result,
      outcome: Object.fromEntries(
        Object.entries(request.outcome).map(([component, outcome]) => [
          component,
          {
            state: outcome.state,
            ...(outcome.why === undefined ? {} : { why: outcome.why }),
            ...(outcome.version === undefined ? {} : { version: outcome.version }),
          },
        ]),
      ),
    })),
});

/**
 * The loader's record as a status answer: the committed Mate and zcp, what an attended update would
 * install of each (the loader's `offer`), the committed zcp's capabilities, its last ask's error,
 * and the loader's own word. An Update is offered while the loader offers the Mate or zcp, the
 * components a person's press asks for (a loader-only offer is no Update the press could end): the
 * loader alone decides eligibility, recovery after a held dev pin ends included. A loader before 1.2.17
 * publishes no offer; its `available` is then its word.
 */
export const loaderMateStatus = (state: LoaderState): MateStatusResult => {
  const mate = state.committed["mate"]?.version ?? "unknown";
  const zcp = state.committed["zcp"]?.version;
  const offer = state.offer ?? state.available;
  const nextMate = offer["mate"];
  const nextZcp = offer["zcp"];
  return {
    installed: mate,
    latest: nextMate ?? mate,
    updateAvailable: nextMate !== undefined || nextZcp !== undefined,
    checkedAt: state.lastAsk ?? state.lastDiscovery ?? NEVER_ASKED,
    ...(state.lastAskError === undefined ? {} : { error: state.lastAskError }),
    ...(state.capabilities["zcp"] === undefined ? {} : { capabilities: state.capabilities["zcp"] }),
    ...(zcp === undefined
      ? {}
      : { zcp: { installed: zcp, latest: nextZcp ?? zcp, behind: nextZcp !== undefined } }),
    loader: loaderView(state),
  };
};
