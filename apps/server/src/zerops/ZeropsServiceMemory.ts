/**
 * ZeropsServiceMemory - how much RAM a service may grow to.
 *
 * The container cannot say it: its cgroup limit is the RAM Zerops grants it at that moment, which
 * follows use up to the service's maximum. Node sizes its heap from that momentary grant, so a
 * check on an idle service got a heap of some 256 MB and died in a build the service has RAM for.
 * The maximum is the service's own setting at Zerops, read with the Mate's key when a command
 * starts, since a person may raise it between two checks.
 *
 * @module ZeropsServiceMemory
 */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { HttpClient } from "effect/http";

import { ServerConfig } from "../config.ts";
import { requestWithMateKey, ZeropsMateKey } from "./ZeropsMateKey.ts";
import { readJson, unavailable, zeropsGet } from "./zeropsApiRead.ts";

export interface ZeropsServiceMemoryService {
  /** The service's RAM maximum in GB; `null` where Zerops did not say it. */
  readonly maximumGb: (serviceId: string) => Effect.Effect<number | null>;
}

export class ZeropsServiceMemory extends Context.Service<
  ZeropsServiceMemory,
  ZeropsServiceMemoryService
>()("t3/zerops/ZeropsServiceMemory") {}

const field = (value: unknown, name: string): unknown =>
  typeof value === "object" && value !== null
    ? (value as Readonly<Record<string, unknown>>)[name]
    : undefined;

/** The RAM maximum in a `GET /service-stack/{id}` body: the effective autoscaling's. */
export const maximumGbOf = (body: unknown): number | null => {
  const vertical = field(field(body, "currentAutoscaling"), "verticalAutoscaling");
  const gb = field(field(vertical, "maxResource"), "memoryGBytes");
  return typeof gb === "number" && Number.isFinite(gb) && gb > 0 ? gb : null;
};

export const layer = Layer.effect(
  ZeropsServiceMemory,
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    const mateKey = yield* ZeropsMateKey;
    const httpClient = yield* HttpClient.HttpClient;
    const call = { op: "the service's RAM maximum read", bound: "4 seconds" } as const;

    const maximumGb: ZeropsServiceMemoryService["maximumGb"] = (serviceId) =>
      Effect.gen(function* () {
        if (config.zerops === undefined) return null;
        const url = `${config.zerops.apiBaseUrl}/service-stack/${encodeURIComponent(serviceId)}`;
        const { response } = yield* requestWithMateKey(mateKey, (token) =>
          zeropsGet({ url, token, ...call }),
        );
        if (response === undefined) return yield* unavailable("this Mate has no Zerops key");
        if (response.status !== 200) {
          return yield* unavailable(`Zerops answered ${call.op} with ${response.status}.`);
        }
        return maximumGbOf(yield* readJson(response, call));
      }).pipe(
        // The command runs either way, with Node's own heap limit.
        Effect.catchTags({
          ZeropsApiUnavailableError: (error) =>
            Effect.as(
              Effect.logWarning("crew check: the service's RAM maximum is unread", {
                serviceId,
                reason: error.reason,
              }),
              null,
            ),
        }),
        Effect.provideService(HttpClient.HttpClient, httpClient),
      );

    return ZeropsServiceMemory.of({ maximumGb });
  }),
);
