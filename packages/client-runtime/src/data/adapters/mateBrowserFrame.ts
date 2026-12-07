/** One demanded Mate browser relay. Source identity, never the mounted card, chooses a call slot. */
import { WS_METHODS, type EnvironmentId, type ZeropsBrowserStreamEvent } from "@t3tools/contracts";
import type { EnvironmentRegistry } from "../../connection/registry.ts";
import {
  mateBrowserFrameId,
  mateBrowserFrameScope,
  mateBrowserStreamId,
} from "../families/mateBrowserFrame.ts";
import type { Row } from "../reducer.ts";
import type { AccountStore } from "../store.ts";
import {
  makeMateFrameSink,
  makeMateFrameWire,
  startMateFrameStream,
  type MateFrameWire,
} from "./mateFrameStream.ts";

export function makeMateBrowserFrameSink({
  store,
  environmentId,
}: {
  readonly store: AccountStore;
  readonly environmentId: string;
}) {
  const scope = mateBrowserFrameScope(environmentId);
  const streamId = mateBrowserStreamId(environmentId);
  let observedCalls: ReadonlyMap<string, number> = new Map();
  return makeMateFrameSink<ZeropsBrowserStreamEvent>(store, {
    scope,
    linkFact: `mateBrowserFrame:${streamId}`,
    begin: () => {
      observedCalls = new Map();
    },
    rowsOf: (event, revision) => {
      const rows: Row[] = [];
      if (
        event.type !== "state" &&
        event.callId !== undefined &&
        event.threadId !== undefined &&
        event.revision !== undefined &&
        Number.isInteger(event.revision) &&
        event.revision >= 0 &&
        event.completeness === "complete"
      ) {
        const frame =
          event.type === "frame" ? event : event.type === "call-result" ? event.frame : undefined;
        if (frame !== undefined) {
          const id = mateBrowserFrameId(environmentId, event.threadId, event.callId);
          if ((observedCalls.get(id) ?? -1) < event.revision)
            observedCalls = new Map(observedCalls).set(id, event.revision);
          rows.push({
            family: "mateBrowserFrame",
            id,
            value: {
              kind: "call",
              callId: event.callId,
              threadId: event.threadId,
              revision: event.revision,
              frame,
            },
            revision: {
              kind: "mate-browser-frame",
              callId: event.callId,
              revision: event.revision,
            },
          });
        }
      }
      rows.unshift({
        family: "mateBrowserFrame",
        id: streamId,
        value: { kind: "stream", observedCalls },
        revision,
      });
      return rows;
    },
    deny: () => {
      for (const [key, fact] of store.state().facts) {
        if (!key.startsWith("mateBrowserFrame:") || fact.scope !== scope) continue;
        store.dispatch({
          kind: "access",
          family: "mateBrowserFrame",
          id: key.slice("mateBrowserFrame:".length),
          access: "denied",
        });
      }
    },
  });
}

export function makeMateBrowserFrameWire(options: {
  readonly registry: EnvironmentRegistry["Service"];
  readonly environmentId: EnvironmentId;
}): MateFrameWire<ZeropsBrowserStreamEvent> {
  return makeMateFrameWire({
    ...options,
    subscribe: (client) => client[WS_METHODS.subscribeZeropsBrowserStream]({ callFrames: true }),
  });
}

export function startMateBrowserFrames(options: {
  readonly environmentId: string;
  readonly store: AccountStore;
  readonly wire: MateFrameWire<ZeropsBrowserStreamEvent>;
}) {
  const { store, environmentId, wire } = options;
  return startMateFrameStream({
    key: `mate:browser-${environmentId}`,
    scope: mateBrowserFrameScope(environmentId),
    store,
    sink: makeMateBrowserFrameSink({ store, environmentId }),
    wire,
    ended: "The Mate's browser relay ended.",
  });
}
