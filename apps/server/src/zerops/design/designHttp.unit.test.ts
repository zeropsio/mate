import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { HttpRouter, HttpServerRequest } from "effect/http";

import { Designs } from "./Designs.ts";
import { designRouteLayer } from "./designHttp.ts";

/**
 * What the agent's browser in the container sends for the script of a page the Mate serves sandboxed
 * (`screen`, `sheet`), as headless Chrome sends it: straight to the server's own port, no origin,
 * nothing forwarded. Through nginx a request carries `x-forwarded-for`.
 */
const SCRIPT = {
  accept: "*/*",
  "sec-fetch-site": "cross-site",
  "sec-fetch-mode": "no-cors",
  "sec-fetch-dest": "script",
};

const asked = (headers: Record<string, string>, address: string) =>
  Effect.gen(function* () {
    const handler = yield* HttpRouter.toHttpEffect(designRouteLayer);
    const request = HttpServerRequest.fromWeb(
      new Request("http://127.0.0.1:3773/api/mate/design/tailwind.js", { headers }),
    ).modify({ remoteAddress: Option.some(address) });
    const response = yield* handler.pipe(
      Effect.provideService(HttpServerRequest.HttpServerRequest, request),
    );
    return response.status;
  }).pipe(Effect.scoped, Effect.provide(Layer.merge(NodeServices.layer, Layer.mock(Designs)({}))));

// witness: apps/server/src/zerops/design/designHttp.ts | if (!(yield* localRequest)) return HttpServerResponse.empty({ status: 403 }); → if (route !== TAILWIND_PATH && !(yield* localRequest)) return HttpServerResponse.empty({ status: 403 });
it.effect(
  "DG-TAILWINDLOCAL: Tailwind's build that the screen and the sheet load is answered to the agent's own browser in the container, and to nobody else; breaks: anybody who reaches the Mate reads its files, or an agent's look at a screen draws it without its rules",
  () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* asked(SCRIPT, "127.0.0.1"), 200);
      assert.strictEqual(
        yield* asked({ ...SCRIPT, "x-forwarded-for": "203.0.113.7" }, "127.0.0.1"),
        403,
      );
      assert.strictEqual(
        yield* asked({ ...SCRIPT, origin: "https://mate.example" }, "127.0.0.1"),
        403,
      );
      assert.strictEqual(yield* asked(SCRIPT, "10.0.4.2"), 403);
    }),
);
