import * as ManagedRuntime from "effect/ManagedRuntime";
import type * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SecureRandom from "effect/crypto/SecureRandom";
import { browserHttpClientLayer, browserWebSocketLayer } from "@t3tools/client-runtime/data";

import * as PrimaryEnvironmentHttpClient from "../environments/primary/httpClient";
import { primaryEnvironmentHttpLayer } from "../environments/primary/httpLayer";

import * as ClientTracer from "../observability/clientTracer";

const httpClientLayer = browserHttpClientLayer;
type RuntimeLayerSource =
  | typeof httpClientLayer
  | typeof browserWebSocketLayer
  | typeof SecureRandom.layerWebCrypto
  | typeof ClientTracer.layer;

const primaryHttpRuntime = ManagedRuntime.make(
  PrimaryEnvironmentHttpClient.layer.pipe(Layer.provide(primaryEnvironmentHttpLayer)),
);

export const runPrimaryHttp = <A, E>(
  effect: Effect.Effect<A, E, PrimaryEnvironmentHttpClient.PrimaryEnvironmentHttpClient>,
) => primaryHttpRuntime.runPromise(effect);

const runtimeLayer = Layer.mergeAll(
  httpClientLayer,
  browserWebSocketLayer,
  SecureRandom.layerWebCrypto,
  ClientTracer.layer,
);

export const runtime: ManagedRuntime.ManagedRuntime<
  Layer.Success<RuntimeLayerSource>,
  Layer.Error<RuntimeLayerSource>
> = ManagedRuntime.make(runtimeLayer);

export const runtimeContextLayer: Layer.Layer<
  Layer.Success<RuntimeLayerSource>,
  Layer.Error<RuntimeLayerSource>
> = Layer.effectContext(runtime.contextEffect);
