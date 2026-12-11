import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Socket from "effect/socket/Socket";
import * as ExpoCrypto from "expo-crypto";

import { remoteHttpClientLayer } from "@t3tools/client-runtime/rpc";

import * as Persistence from "../persistence/layer";
import { disposeOnFoundationReplace, type FoundationHotModule } from "./foundation-fast-refresh";

declare const module: { readonly hot?: FoundationHotModule } | undefined;

const httpClientLayer = remoteHttpClientLayer(fetch);
const secureRandomLayer = Layer.succeed(
  SecureRandom.SecureRandom,
  SecureRandom.make(ExpoCrypto.getRandomBytes),
);

type RuntimeLayerSource =
  | typeof Socket.layerWebSocketConstructorGlobal
  | typeof httpClientLayer
  | typeof secureRandomLayer
  | typeof Persistence.layer;

const runtimeLayer = Layer.mergeAll(
  Socket.layerWebSocketConstructorGlobal,
  httpClientLayer,
  secureRandomLayer,
  Persistence.layer,
);

export const runtime: ManagedRuntime.ManagedRuntime<
  Layer.Success<RuntimeLayerSource>,
  Layer.Error<RuntimeLayerSource>
> = ManagedRuntime.make(runtimeLayer);

export const runtimeContextLayer: Layer.Layer<
  Layer.Success<RuntimeLayerSource>,
  Layer.Error<RuntimeLayerSource>
> = Layer.effectContext(runtime.contextEffect);

disposeOnFoundationReplace(typeof module === "undefined" ? undefined : module.hot, () =>
  runtime.dispose(),
);
