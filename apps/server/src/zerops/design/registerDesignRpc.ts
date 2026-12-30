/**
 * The designs' RPC handlers (`subscribeDesigns`, `subscribeDesign`, `designs.*`), spread by `ws.ts`.
 * Each calls one method of `Designs`; scopes stay in `auth/RpcAuthorization.ts`.
 */
import { SessionSubject, WS_METHODS, zeropsUserIdOf, type WsRpcGroup } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";

import type { RpcAdmit } from "../../RpcUpdateAdmission.ts";
import type { ZeropsFrameCheck } from "../ZeropsFrameCheck.ts";
import type { Designs } from "./Designs.ts";
import type { DesignMakes } from "./designMakesLayer.ts";

type DesignRpcTag =
  | typeof WS_METHODS.subscribeDesigns
  | typeof WS_METHODS.subscribeDesignList
  | typeof WS_METHODS.subscribeDesign
  | typeof WS_METHODS.subscribeDesignWriting
  | typeof WS_METHODS.designsWrite
  | typeof WS_METHODS.designsPutAsset
  | typeof WS_METHODS.designsPutPhotoFile
  | typeof WS_METHODS.designsFindFonts
  | typeof WS_METHODS.designsTakeFont
  | typeof WS_METHODS.designsCopy
  | typeof WS_METHODS.designsVectorise
  | typeof WS_METHODS.designsBringPage
  | typeof WS_METHODS.designsTakePicture
  | typeof WS_METHODS.designsReadPage
  | typeof WS_METHODS.designsMove
  | typeof WS_METHODS.designsMerge
  | typeof WS_METHODS.designsAddToDraft
  | typeof WS_METHODS.designsBringIn
  | typeof WS_METHODS.designsPageFraming
  | typeof WS_METHODS.designsHistory
  | typeof WS_METHODS.designsPast
  | typeof WS_METHODS.designsBringBack
  | typeof WS_METHODS.subscribeDesignMaking
  | typeof WS_METHODS.designsMadeOffer
  | typeof WS_METHODS.designsMake
  | typeof WS_METHODS.designsMadeRead
  | typeof WS_METHODS.designsMadePlaced;

type DesignRpc = Extract<RpcGroup.Rpcs<typeof WsRpcGroup>, { readonly _tag: DesignRpcTag }>;

type DesignRpcHandlers = {
  readonly [Current in DesignRpc as Rpc.Tag<Current>]: Rpc.ToHandlerFn<Current>;
};

export const registerDesignRpc = (deps: {
  readonly designs: Designs["Service"];
  readonly makes: DesignMakes["Service"];
  readonly frameCheck: ZeropsFrameCheck["Service"];
  readonly admit: RpcAdmit;
  /** The signed-in caller: whose hand a write is. */
  readonly subject: string;
}) => {
  const userId = zeropsUserIdOf(SessionSubject.make(deps.subject));
  const by = (writer: string | undefined) =>
    userId === undefined
      ? null
      : ({ kind: "person", id: userId, name: writer ?? "Someone" } as const);
  return {
    [WS_METHODS.subscribeDesigns]: () => deps.designs.list,
    [WS_METHODS.subscribeDesignList]: () => deps.designs.listEvents,
    [WS_METHODS.subscribeDesign]: (input) => deps.designs.subscribe(input.path),
    [WS_METHODS.subscribeDesignWriting]: (input) => deps.designs.writing(input.path),
    [WS_METHODS.designsWrite]: (input) =>
      deps.admit(WS_METHODS.designsWrite, deps.designs.write(input, by(input.writer))),
    [WS_METHODS.designsPutAsset]: (input) =>
      deps.admit(WS_METHODS.designsPutAsset, deps.designs.putAsset(input, by(input.writer))),
    [WS_METHODS.designsPutPhotoFile]: (input) =>
      deps.admit(
        WS_METHODS.designsPutPhotoFile,
        deps.designs.putPhotoFile(input, by(input.writer)),
      ),
    [WS_METHODS.designsFindFonts]: (input) =>
      deps.admit(WS_METHODS.designsFindFonts, deps.designs.findFonts(input)),
    [WS_METHODS.designsTakeFont]: (input) =>
      deps.admit(WS_METHODS.designsTakeFont, deps.designs.takeFont(input, by(input.writer))),
    [WS_METHODS.designsCopy]: (input) =>
      deps.admit(WS_METHODS.designsCopy, deps.designs.copy(input, by(input.writer))),
    [WS_METHODS.designsBringPage]: (input) =>
      deps.admit(WS_METHODS.designsBringPage, deps.designs.bringPage(input, by(input.writer))),
    [WS_METHODS.designsTakePicture]: (input) =>
      deps.admit(WS_METHODS.designsTakePicture, deps.designs.takePicture(input, by(input.writer))),
    [WS_METHODS.designsReadPage]: (input) => deps.designs.readPage(input),
    [WS_METHODS.designsVectorise]: (input) =>
      deps.admit(WS_METHODS.designsVectorise, deps.designs.vectorise(input)),
    [WS_METHODS.designsMove]: (input) =>
      deps.admit(WS_METHODS.designsMove, deps.designs.move(input.path, by(input.writer))),
    [WS_METHODS.designsMerge]: (input) =>
      deps.admit(WS_METHODS.designsMerge, deps.designs.merge(input.path)),
    [WS_METHODS.designsAddToDraft]: (input) =>
      deps.admit(WS_METHODS.designsAddToDraft, deps.designs.addToDraft(input.path)),
    [WS_METHODS.designsBringIn]: (input) =>
      deps.admit(WS_METHODS.designsBringIn, deps.designs.bringIn(input.path)),
    [WS_METHODS.designsPageFraming]: (input) => deps.frameCheck.checkPage(input),
    [WS_METHODS.designsHistory]: (input) => deps.designs.history(input.path),
    [WS_METHODS.designsPast]: (input) => deps.designs.stateAt(input.path, input.id),
    [WS_METHODS.designsBringBack]: (input) =>
      deps.admit(
        WS_METHODS.designsBringBack,
        Effect.as(deps.designs.bringBack(input, by(input.writer)), {}),
      ),
    // A press makes as the signed-in person: their own key pays only for their own presses.
    [WS_METHODS.subscribeDesignMaking]: (input) => deps.makes.making(input.path, userId ?? null),
    [WS_METHODS.designsMadeOffer]: (input) =>
      deps.admit(WS_METHODS.designsMadeOffer, deps.makes.offer(input.kind, userId ?? null)),
    [WS_METHODS.designsMake]: (input) =>
      deps.admit(
        WS_METHODS.designsMake,
        deps.makes.make(
          input,
          userId === undefined ? null : { id: userId, name: input.writer ?? "Someone" },
        ),
      ),
    [WS_METHODS.designsMadeRead]: (input) =>
      deps.admit(WS_METHODS.designsMadeRead, Effect.as(deps.makes.read(input.path, input.id), {})),
    [WS_METHODS.designsMadePlaced]: (input) =>
      deps.admit(
        WS_METHODS.designsMadePlaced,
        Effect.as(deps.makes.placed(input.path, input.id), {}),
      ),
  } satisfies DesignRpcHandlers;
};
