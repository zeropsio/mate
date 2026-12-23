/**
 * The designs' RPC handlers (`subscribeDesigns`, `subscribeDesign`, `designs.*`), spread by `ws.ts`.
 * Each calls one method of `Designs`; scopes stay in `auth/RpcAuthorization.ts`.
 */
import { WS_METHODS, type WsRpcGroup } from "@t3tools/contracts";
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";

import type { RpcAdmit } from "../../RpcUpdateAdmission.ts";
import type { Designs } from "./Designs.ts";

type DesignRpcTag =
  | typeof WS_METHODS.subscribeDesigns
  | typeof WS_METHODS.subscribeDesign
  | typeof WS_METHODS.designsWrite
  | typeof WS_METHODS.designsPutAsset;

type DesignRpc = Extract<RpcGroup.Rpcs<typeof WsRpcGroup>, { readonly _tag: DesignRpcTag }>;

type DesignRpcHandlers = {
  readonly [Current in DesignRpc as Rpc.Tag<Current>]: Rpc.ToHandlerFn<Current>;
};

export const registerDesignRpc = (deps: {
  readonly designs: Designs["Service"];
  readonly admit: RpcAdmit;
}) =>
  ({
    [WS_METHODS.subscribeDesigns]: () => deps.designs.list,
    [WS_METHODS.subscribeDesign]: (input) => deps.designs.subscribe(input.path),
    [WS_METHODS.designsWrite]: (input) =>
      deps.admit(WS_METHODS.designsWrite, deps.designs.write(input)),
    [WS_METHODS.designsPutAsset]: (input) =>
      deps.admit(WS_METHODS.designsPutAsset, deps.designs.putAsset(input)),
  }) satisfies DesignRpcHandlers;
