/** One demanded view of the person's computers per Mate: the account store holds what it says. */
import { WS_METHODS, type EnvironmentId, type ZeropsComputerEvent } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import type { EnvironmentRegistry } from "../../connection/registry.ts";
import { createEnvironmentRpcCommand } from "../../state/runtime.ts";
import {
  type ComputersView,
  computersUnheard,
  foldComputersEvent,
} from "../../zerops/computers.ts";
import { personComputersId, personComputersScope } from "../families/personComputers.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import {
  makeMateFrameSink,
  makeMateFrameWire,
  startMateFrameStream,
  type MateFrameWire,
} from "./mateFrameStream.ts";

export function makePersonComputersSink({
  store,
  environmentId,
}: {
  readonly store: AccountStore;
  readonly environmentId: string;
}) {
  const id = personComputersId(environmentId);
  const retained = readsOfState(store.state()).fact("personComputers", id);
  let view: ComputersView | undefined;
  if (retained.kind === "known") view = retained.value;
  return makeMateFrameSink<ZeropsComputerEvent>(store, {
    scope: personComputersScope(environmentId),
    linkFact: `personComputers:${id}`,
    // A window kept from an earlier session is never taken for how the app looks now.
    begin: () => {
      view = view === undefined ? undefined : computersUnheard(view);
    },
    rowsOf: (event, revision) => {
      view = foldComputersEvent(view, event);
      return view === undefined ? [] : [{ family: "personComputers", id, value: view, revision }];
    },
    deny: () => store.dispatch({ kind: "access", family: "personComputers", id, access: "denied" }),
  });
}

export function makePersonComputersWire(options: {
  readonly registry: EnvironmentRegistry["Service"];
  readonly environmentId: EnvironmentId;
  readonly wordsOnly: boolean;
}): MateFrameWire<ZeropsComputerEvent> {
  return makeMateFrameWire({
    ...options,
    subscribe: (client) =>
      client[WS_METHODS.subscribeZeropsComputers]({ wordsOnly: options.wordsOnly }),
  });
}

export function startPersonComputers(options: {
  /** The Mate's, or its slot in words alone (`personComputersInWords`). */
  readonly environmentId: string;
  readonly store: AccountStore;
  readonly wire: MateFrameWire<ZeropsComputerEvent>;
}) {
  const { store, environmentId, wire } = options;
  return startMateFrameStream({
    key: `mate:computers-${environmentId}`,
    scope: personComputersScope(environmentId),
    store,
    sink: makePersonComputersSink({ store, environmentId }),
    wire,
    ended: "The Mate's view of the computers ended.",
  });
}

/** What the person presses in the tab, on the same typed Mate transport as the view. */
export function makePersonComputerActCommand<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return createEnvironmentRpcCommand(runtime, {
    label: "environment-data:zerops:computerAct",
    tag: WS_METHODS.zeropsComputerAct,
  });
}

/** One picture made on the computer, read when the person opens it. */
export function makePersonComputerPictureCommand<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return createEnvironmentRpcCommand(runtime, {
    label: "environment-data:zerops:computerPicture",
    tag: WS_METHODS.zeropsComputerPicture,
  });
}
