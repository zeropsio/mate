import { ORCHESTRATION_WS_METHODS, type WsRpcGroup } from "@t3tools/contracts";
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import type * as Scope from "effect/Scope";

import type { ServerConfig } from "../config.ts";
import type { ProjectionSnapshotQueryShape } from "./Services/ProjectionSnapshotQuery.ts";
import { makeShellStream } from "./shellStream.ts";
import { readWorkflowScript } from "./workflowScriptQuery.ts";

type OrchestrationRpcTag =
  | typeof ORCHESTRATION_WS_METHODS.getWorkflowScript
  | typeof ORCHESTRATION_WS_METHODS.subscribeShell;

type OrchestrationRpc = Extract<
  RpcGroup.Rpcs<typeof WsRpcGroup>,
  { readonly _tag: OrchestrationRpcTag }
>;

type OrchestrationRpcHandlers = {
  readonly [Current in OrchestrationRpc as Rpc.Tag<Current>]: Rpc.ToHandlerFn<
    Current,
    Rpc.Tag<Current> extends typeof ORCHESTRATION_WS_METHODS.getWorkflowScript
      ? ServerConfig
      : Rpc.Tag<Current> extends typeof ORCHESTRATION_WS_METHODS.subscribeShell
        ? Scope.Scope
        : never
  >;
};

interface RegisterOrchestrationRpcDeps {
  readonly projectionSnapshotQuery: ProjectionSnapshotQueryShape;
}

export const registerOrchestrationRpc = ({
  projectionSnapshotQuery,
}: RegisterOrchestrationRpcDeps) => {
  const shellStream = makeShellStream({ projectionSnapshotQuery });
  return {
    [ORCHESTRATION_WS_METHODS.getWorkflowScript]: (input) =>
      readWorkflowScript({ scriptPath: input.scriptPath }),
    [ORCHESTRATION_WS_METHODS.subscribeShell]: (input) => shellStream(input),
  } satisfies OrchestrationRpcHandlers;
};
