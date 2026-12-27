/**
 * Whether the page at one of this Mate's own addresses lets Mate's pane frame it, read when the
 * pane opens it (Karel 12-17 #904).
 *
 * A page that refuses framing (`X-Frame-Options`, or a `Content-Security-Policy`
 * `frame-ancestors` naming no Mate origin, as Django sends by default) would draw Chrome's broken
 * page in the pane. The pane asks here first: the server GETs the exact address, follows its
 * redirects, and reads the final answer's headers against the pane's own origin
 * (`frameCheck.logic.ts`). The pane draws the verdict; it never reads the headers itself, which
 * a cross-origin frame cannot.
 *
 * Only the Mate's own project's addresses are fetched (`isOwnAddress`), every redirect hop
 * included: the call cannot be pointed at any other host. Anything else, a hop that leaves them, or
 * a page that does not answer within {@link CHECK_BUDGET} is `unchecked`, and the pane frames the
 * page as it always has.
 *
 * A design's canvas shows pages of other sites too (`checkPage`, behind the design's operate door):
 * those are fetched as a design reads a page (`pageAddress`: http or https, never the container's
 * loopback), every hop included.
 *
 * @module ZeropsFrameCheck
 */
import type { ZeropsFrameCheckInput, ZeropsFrameCheckResult } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { FetchHttpClient, HttpClient } from "effect/http";

import { ServerConfig } from "../config.ts";
import { pageAddress } from "./design/designBrowser.ts";
import {
  framingRefusal,
  isOwnAddress,
  ownAddressesOf,
  type OwnAddresses,
} from "./frameCheck.logic.ts";

/** The longest the pane's check waits on the page, its redirects included. */
const CHECK_BUDGET = Duration.seconds(8);

/** Redirects followed before the check gives up, as a browser would long before its own limit. */
const MAX_REDIRECTS = 5;

export class ZeropsFrameCheck extends Context.Service<
  ZeropsFrameCheck,
  {
    readonly check: (input: ZeropsFrameCheckInput) => Effect.Effect<ZeropsFrameCheckResult>;
    /** The same answer for a page of another site a design shows. */
    readonly checkPage: (input: ZeropsFrameCheckInput) => Effect.Effect<ZeropsFrameCheckResult>;
  }
>()("t3/zerops/ZeropsFrameCheck") {}

const header = (headers: Readonly<Record<string, string>>, name: string): ReadonlyArray<string> => {
  const value = headers[name];
  return value === undefined || value.trim() === "" ? [] : [value];
};

export const make = (own: OwnAddresses | undefined) =>
  Effect.gen(function* () {
    const http = yield* HttpClient.HttpClient;

    const follow = (input: ZeropsFrameCheckInput, fetches: (url: string) => boolean) =>
      Effect.gen(function* () {
        let url = input.url;
        for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
          const response = yield* http.get(url, { headers: { accept: "text/html,*/*" } });
          const location = response.headers["location"];
          if (response.status >= 300 && response.status < 400 && location !== undefined) {
            const next = URL.parse(location, url)?.href;
            if (next === undefined || !fetches(next))
              return { verdict: "unchecked", reason: "left-own" } as const;
            url = next;
            continue;
          }
          const refusal = framingRefusal(
            {
              contentType: response.headers["content-type"] ?? null,
              xFrameOptions: header(response.headers, "x-frame-options"),
              contentSecurityPolicy: header(response.headers, "content-security-policy"),
            },
            input.origin,
          );
          return refusal === null
            ? ({ verdict: "frames", status: response.status } as const)
            : ({ verdict: "refuses", header: refusal } as const);
        }
        return { verdict: "unchecked", reason: "unanswered" } as const;
      });

    const answer = (
      input: ZeropsFrameCheckInput,
      fetches: (url: string) => boolean,
    ): Effect.Effect<ZeropsFrameCheckResult> =>
      !fetches(input.url)
        ? Effect.succeed({ verdict: "unchecked", reason: "not-own" })
        : follow(input, fetches).pipe(
            Effect.scoped,
            Effect.provideService(FetchHttpClient.RequestInit, { redirect: "manual" }),
            // The page is a person's app: it is sent no trace of the Mate's.
            Effect.provideService(HttpClient.TracerPropagationEnabled, false),
            Effect.timeoutOption(CHECK_BUDGET),
            Effect.map(
              Option.getOrElse(() => ({ verdict: "unchecked", reason: "unanswered" }) as const),
            ),
            // The pane frames the page as it would unchecked; the cause stays in the Mate's log.
            Effect.catch((error) =>
              Effect.logWarning("frame check failed", { reason: error.message }).pipe(
                Effect.as({ verdict: "unchecked", reason: "failed" } as const),
              ),
            ),
            Effect.withSpan("ZeropsFrameCheck.check"),
          );

    const check = (input: ZeropsFrameCheckInput) =>
      answer(input, (url) => own !== undefined && isOwnAddress(url, own));
    const checkPage = (input: ZeropsFrameCheckInput) =>
      answer(input, (url) => pageAddress(url) !== null);

    return ZeropsFrameCheck.of({ check, checkPage });
  });

/** The check for this container's own project, as its public origin names it; none elsewhere. */
export const layer = Layer.effect(
  ZeropsFrameCheck,
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    return yield* make(ownAddressesOf(config.zerops?.publicOrigin));
  }),
).pipe(Layer.provide(FetchHttpClient.layer));
