import {
  type AuthSessionId,
  type ZeropsUserId,
  type TerminalMetadataStreamEvent,
  TerminalSessionLookupError,
  WS_METHODS,
  type WsRpcGroup,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import * as Stream from "effect/Stream";

import type { RpcAdmit } from "../RpcUpdateAdmission.ts";
import type { MateOwner } from "../zerops/ZeropsMateOwner.ts";
import type * as TerminalManager from "./Manager.ts";
import { terminalOutputStream } from "./OutputProtocol.ts";

type TerminalRpcTag =
  | typeof WS_METHODS.terminalOpen
  | typeof WS_METHODS.terminalAttach
  | typeof WS_METHODS.terminalWrite
  | typeof WS_METHODS.terminalResize
  | typeof WS_METHODS.terminalClear
  | typeof WS_METHODS.terminalRestart
  | typeof WS_METHODS.terminalClose
  | typeof WS_METHODS.subscribeTerminalEvents
  | typeof WS_METHODS.subscribeTerminalMetadata;

type TerminalRpc = Extract<RpcGroup.Rpcs<typeof WsRpcGroup>, { readonly _tag: TerminalRpcTag }>;

type TerminalRpcHandlers = {
  readonly [Current in TerminalRpc as Rpc.Tag<Current>]: Rpc.ToHandlerFn<Current, never>;
};

// One viewer per connection: each socket's renderer answers the PTY's queries on its own.
let nextTerminalViewer = 0;

interface RegisterTerminalRpcDeps {
  readonly terminalManager: TerminalManager.TerminalManager["Service"];
  readonly currentSessionId: AuthSessionId;
  /** Who the caller is signed in as; none outside a Zerops Mate. */
  readonly person: ZeropsUserId | undefined;
  /** Whom HQ names the Mate's owner, asked at each open. */
  readonly owner: Effect.Effect<MateOwner>;
  /** Whether the caller may act on the thread's terminals: a running agent sign-in's is its person's alone. */
  readonly isTheirs: (threadId: string) => boolean;
  readonly admit: RpcAdmit;
}

export const registerTerminalRpc = ({
  terminalManager,
  currentSessionId,
  person,
  owner,
  isTheirs,
  admit,
}: RegisterTerminalRpcDeps) => {
  const ifTheirs = <A, E>(
    {
      threadId,
      terminalId = "",
    }: { readonly threadId: string; readonly terminalId?: string | undefined },
    act: Effect.Effect<A, E>,
  ): Effect.Effect<A, E | TerminalSessionLookupError> =>
    Effect.suspend((): Effect.Effect<A, E | TerminalSessionLookupError> =>
      isTheirs(threadId)
        ? act
        : Effect.fail(new TerminalSessionLookupError({ threadId, terminalId })),
    );
  const asOpener = <Input, A, E>(
    input: Input,
    act: (input: Input & TerminalManager.TerminalOpener) => Effect.Effect<A, E>,
  ) =>
    Effect.flatMap(owner, (named) =>
      act({
        ...input,
        openedBy: currentSessionId,
        person,
        owns: person !== undefined && person === named,
      }),
    );
  nextTerminalViewer += 1;
  const viewerId = `${currentSessionId}:${nextTerminalViewer}`;
  return {
    [WS_METHODS.terminalOpen]: (input) =>
      admit(WS_METHODS.terminalOpen, ifTheirs(input, asOpener(input, terminalManager.open))),
    [WS_METHODS.terminalAttach]: (input) =>
      terminalOutputStream(
        (listener, registerCleanup) =>
          asOpener(input, (opened) =>
            terminalManager.attachStream(opened, listener, registerCleanup, viewerId),
          ),
        (listener, registerCleanup) =>
          terminalManager.resyncStream(input, listener, registerCleanup, viewerId),
      ),
    [WS_METHODS.terminalWrite]: (input) =>
      admit(WS_METHODS.terminalWrite, ifTheirs(input, terminalManager.write(input, viewerId))),
    [WS_METHODS.terminalResize]: (input) =>
      admit(WS_METHODS.terminalResize, terminalManager.resize(input)),
    [WS_METHODS.terminalClear]: (input) =>
      admit(WS_METHODS.terminalClear, ifTheirs(input, terminalManager.clear(input))),
    [WS_METHODS.terminalRestart]: (input) =>
      admit(WS_METHODS.terminalRestart, ifTheirs(input, asOpener(input, terminalManager.restart))),
    [WS_METHODS.terminalClose]: (input) =>
      admit(WS_METHODS.terminalClose, ifTheirs(input, terminalManager.close({ ...input, person }))),
    [WS_METHODS.subscribeTerminalEvents]: (_input) =>
      terminalOutputStream(terminalManager.subscribe),
    [WS_METHODS.subscribeTerminalMetadata]: (_input) =>
      Stream.callback<TerminalMetadataStreamEvent>((queue) =>
        Effect.acquireRelease(
          terminalManager.subscribeMetadata((event) => Queue.offer(queue, event)),
          (unsubscribe) => Effect.sync(unsubscribe),
        ),
      ),
  } satisfies TerminalRpcHandlers;
};
