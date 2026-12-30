/**
 * What a Mate makes into one demanded design's boxes: its stream of the whole list
 * (`subscribeDesignMaking`), held as one fact beside the design's, while a canvas shows the design
 * (`mateDesignHost.ts`).
 */
import { WS_METHODS, type DesignMaking, type EnvironmentId } from "@t3tools/contracts";
import * as Stream from "effect/Stream";

import type { EnvironmentRegistry } from "../../connection/registry.ts";
import { mateDesignId, type MateDesignKey } from "../families/mateDesign.ts";
import { mateDesignMakingLink, mateDesignMakingScope } from "../families/mateDesignMaking.ts";
import type { AccountStore } from "../store.ts";
import { makeMateFrameSink, makeMateFrameWire, startMateFrameStream } from "./mateFrameStream.ts";

export function startMateDesignMaking(options: {
  readonly key: MateDesignKey;
  readonly store: AccountStore;
  readonly registry: EnvironmentRegistry["Service"];
}) {
  const { store, key } = options;
  const id = mateDesignId(key);
  const scope = mateDesignMakingScope(key);
  const sink = makeMateFrameSink<ReadonlyArray<DesignMaking>>(store, {
    scope,
    linkFact: `mateDesignMaking:${id}`,
    // Each word is the whole list: a new session's first replaces what stood.
    begin: () => {},
    rowsOf: (list, revision) => [{ family: "mateDesignMaking", id, value: list, revision }],
    deny: () =>
      store.dispatch({ kind: "access", family: "mateDesignMaking", id, access: "denied" }),
  });
  const wire = makeMateFrameWire<ReadonlyArray<DesignMaking>>({
    registry: options.registry,
    environmentId: key.environmentId as EnvironmentId,
    subscribe: (client) =>
      client[WS_METHODS.subscribeDesignMaking]({ path: key.path }).pipe(
        Stream.catchTag("DesignError", (error) =>
          Stream.fail({ message: error.message, refused: true as const }),
        ),
      ),
  });
  return startMateFrameStream({
    key: mateDesignMakingLink(key),
    scope,
    store,
    sink,
    wire,
    ended: "The Mate stopped telling what it makes.",
  });
}
