/** One demanded Mac live view per Mate: the account store holds its state and window. */
import { WS_METHODS, type EnvironmentId, type ZeropsMacStreamEvent } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import type { EnvironmentRegistry } from "../../connection/registry.ts";
import { createEnvironmentRpcCommand } from "../../state/runtime.ts";
import { foldMacViewEvent, INITIAL_MAC_VIEW_STATE } from "../../zerops/macView.ts";
import { mateMacViewId, mateMacViewScope } from "../families/mateMacView.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import {
  makeMateFrameSink,
  makeMateFrameWire,
  startMateFrameStream,
  type MateFrameWire,
} from "./mateFrameStream.ts";

export function makeMateMacViewSink({
  store,
  environmentId,
}: {
  readonly store: AccountStore;
  readonly environmentId: string;
}) {
  const id = mateMacViewId(environmentId);
  const retained = readsOfState(store.state()).fact("mateMacView", id);
  let state = retained.kind === "known" ? retained.value.state : INITIAL_MAC_VIEW_STATE;
  let currentFrame = false;
  return makeMateFrameSink<ZeropsMacStreamEvent>(store, {
    scope: mateMacViewScope(environmentId),
    linkFact: `mateMacView:${id}`,
    begin: () => {
      currentFrame = false;
    },
    rowsOf: (event, revision) => {
      state = foldMacViewEvent(state, event);
      if (event.type === "frame") currentFrame = true;
      else if (event.status !== "live") currentFrame = false;
      return [{ family: "mateMacView", id, value: { state, currentFrame }, revision }];
    },
    deny: () => store.dispatch({ kind: "access", family: "mateMacView", id, access: "denied" }),
  });
}

export function makeMateMacViewWire(options: {
  readonly registry: EnvironmentRegistry["Service"];
  readonly environmentId: EnvironmentId;
}): MateFrameWire<ZeropsMacStreamEvent> {
  return makeMateFrameWire({
    ...options,
    subscribe: (client) => client[WS_METHODS.subscribeZeropsMacStream]({}),
  });
}

export function startMateMacView(options: {
  readonly environmentId: string;
  readonly store: AccountStore;
  readonly wire: MateFrameWire<ZeropsMacStreamEvent>;
}) {
  const { store, environmentId, wire } = options;
  return startMateFrameStream({
    key: `mate:mac-${environmentId}`,
    scope: mateMacViewScope(environmentId),
    store,
    sink: makeMateMacViewSink({ store, environmentId }),
    wire,
    ended: "The Mate's Mac view ended.",
  });
}

/** Forgets the paired Mac on the Mate, on the same typed Mate transport as the view. */
export function makeMateMacForgetCommand<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return createEnvironmentRpcCommand(runtime, {
    label: "environment-data:zerops:macForget",
    tag: WS_METHODS.zeropsMacForget,
  });
}

/** A click or typed text for the Mac's app, on the same typed Mate transport as the view. */
export function makeMateMacInputCommand<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return createEnvironmentRpcCommand(runtime, {
    label: "environment-data:zerops:macInput",
    tag: WS_METHODS.zeropsMacInput,
  });
}
