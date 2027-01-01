import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ProviderDriverKind, ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as ServerConfig from "../../config.ts";
import { ProviderUnsupportedError } from "../Errors.ts";
import { ProviderAdapterRegistry } from "../Services/ProviderAdapterRegistry.ts";
import { ProviderService } from "../Services/ProviderService.ts";
import {
  ProviderSessionDirectory,
  type ProviderRuntimeBinding,
} from "../Services/ProviderSessionDirectory.ts";
import * as ProviderEventLoggers from "./ProviderEventLoggers.ts";
import { ProviderServiceLive } from "./ProviderService.ts";

// witness: apps/server/src/provider/Layers/ProviderService.ts | Effect.catchTags({ ProviderUnsupportedError: () => → Effect.catchTags({ ProviderValidationError: () =>
it.effect(
  "PSV-LOGINGONE: A session whose login was removed from the Mate stops: its agent ended with the login, and its row says stopped; breaks: a login removed while a conversation's session on it is open holds every update and restart of the Mate",
  () =>
    Effect.gen(function* () {
      const threadId = ThreadId.make("chat/s/1");
      const written: Array<ProviderRuntimeBinding> = [];
      const binding = {
        threadId,
        provider: ProviderDriverKind.make("claudeAgent"),
        providerInstanceId: ProviderInstanceId.make("claudeAgent-second"),
      };
      const layer = ProviderServiceLive.pipe(
        Layer.provide(
          Layer.mock(ProviderAdapterRegistry)({
            getByInstance: (provider) => Effect.fail(new ProviderUnsupportedError({ provider })),
            listInstances: () => Effect.succeed([]),
            subscribeChanges: Effect.flatMap(PubSub.unbounded<void>(), PubSub.subscribe),
          }),
        ),
        Layer.provide(
          Layer.mock(ProviderSessionDirectory)({
            getBinding: () => Effect.succeed(Option.some(binding)),
            upsert: (row) => Effect.sync(() => void written.push(row)),
            listBindings: () => Effect.succeed([]),
            listThreadIds: () => Effect.succeed([]),
          }),
        ),
        Layer.provide(
          Layer.succeed(
            ProviderEventLoggers.ProviderEventLoggers,
            ProviderEventLoggers.NoOpProviderEventLoggers,
          ),
        ),
        Layer.provide(ServerConfig.layerTest("/tmp", { prefix: "provider-stop-" })),
        Layer.provide(NodeServices.layer),
      );
      const stopped = yield* Effect.flatMap(ProviderService, (service) =>
        service.stopSession({ threadId }),
      ).pipe(Effect.provide(layer), Effect.exit);
      expect(stopped).toStrictEqual(Exit.void);
      expect(written).toMatchObject([{ ...binding, status: "stopped" }]);
    }),
);
