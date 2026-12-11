import type { ZeropsBrowserFrame } from "@t3tools/contracts";
import {
  mateBrowserFrameId,
  mateBrowserFrameScope,
  mateBrowserStreamId,
} from "../families/mateBrowserFrame.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";

export interface MateBrowserFrameRead {
  readonly kind: "unknown" | "known" | "absent" | "refused";
  readonly frame: ZeropsBrowserFrame | null;
  readonly freshness: "live" | "stale" | "unknown";
}
export const UNKNOWN_BROWSER_FRAME: MateBrowserFrameRead = {
  kind: "unknown",
  frame: null,
  freshness: "unknown",
};
export const mateBrowserFrame: Projection<
  {
    readonly environmentId: string;
    readonly callId: string;
    readonly threadId: string;
  },
  MateBrowserFrameRead
> = {
  name: "mateBrowserFrame",
  keyOf: ({ environmentId, threadId, callId }) =>
    mateBrowserFrameId(environmentId, threadId, callId),
  derive: (read, { environmentId, threadId, callId }) => {
    const scope = mateBrowserFrameScope(environmentId);
    const stream = read.stream(scope);
    if (stream.phase === "refused") return { kind: "refused", frame: null, freshness: "unknown" };
    const id = mateBrowserFrameId(environmentId, threadId, callId);
    const fact = read.fact("mateBrowserFrame", id);
    if (fact.kind !== "known" || fact.value.kind !== "call") return UNKNOWN_BROWSER_FRAME;
    const observation = read.fact("mateBrowserFrame", mateBrowserStreamId(environmentId));
    const observed =
      observation.kind === "known" &&
      observation.value.kind === "stream" &&
      observation.value.observedCalls.get(id) === fact.value.revision;
    const frame = fact.value.frame;
    return {
      kind: frame === null ? "absent" : "known",
      frame,
      freshness: stream.phase === "live" && observed ? "live" : "stale",
    };
  },
  equals: sameValue,
};
/** A run's checks read each call's own frame; another call's picture cannot fill its slot. */
export const mateBrowserFrames: Projection<
  {
    readonly environmentId: string;
    readonly threadId: string;
    readonly callIds: ReadonlyArray<string | null>;
  },
  ReadonlyArray<MateBrowserFrameRead>
> = {
  name: "mateBrowserFrames",
  keyOf: (input) => JSON.stringify(input),
  derive: (read, { environmentId, threadId, callIds }) =>
    callIds.map((callId) =>
      callId === null
        ? UNKNOWN_BROWSER_FRAME
        : read.derived(mateBrowserFrame, { environmentId, threadId, callId }),
    ),
  equals: sameValue,
};
