import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import { framingRefusal, isOwnAddress, ownAddressesOf } from "./frameCheck.logic.ts";
import * as ZeropsFrameCheck from "./ZeropsFrameCheck.ts";

const MATE = "https://zcp-2fa4-8080.prg1.zerops.app";
const own = ownAddressesOf(MATE)!;
const html = {
  contentType: "text/html; charset=utf-8",
  xFrameOptions: [],
  contentSecurityPolicy: [],
};

/** A page server answering each address as `pages` says, recording what was asked. */
function pages(
  answers: Readonly<Record<string, { status: number; headers: Record<string, string> }>>,
) {
  const asked: Array<string> = [];
  const http = HttpClient.make((request) =>
    Effect.sync(() => {
      asked.push(request.url);
      const answer = answers[request.url] ?? { status: 404, headers: {} };
      return HttpClientResponse.fromWeb(
        request,
        new Response("<html></html>", { status: answer.status, headers: answer.headers }),
      );
    }),
  );
  return { asked, http };
}

const check = (http: HttpClient.HttpClient, url: string) =>
  ZeropsFrameCheck.make(own).pipe(
    Effect.provideService(HttpClient.HttpClient, http),
    Effect.flatMap((service) => service.check({ url, origin: MATE })),
  );

// witness: apps/server/src/zerops/frameCheck.logic.ts | return first === "DENY" || first === "SAMEORIGIN" ? `X-Frame-Options: ${options}` : null; → return first === "DENY" ? `X-Frame-Options: ${options}` : null;
it.effect(
  "RH-FRAMEREFUSES: The pane's check GETs the exact address of the Mate's own app, follows its redirects within the project, and answers refuses with the header when the final page sends X-Frame-Options DENY or SAMEORIGIN, frames when it sends neither; breaks: Django's default SAMEORIGIN page reads framed and the pane shows Chrome's broken page",
  () =>
    Effect.gen(function* () {
      const preview = "https://app-2fa4.prg1.zerops.app/";
      const login = "https://app-2fa4.prg1.zerops.app/login/";
      const { asked, http } = pages({
        [preview]: { status: 302, headers: { location: "/login/" } },
        [login]: {
          status: 200,
          headers: { "content-type": "text/html", "x-frame-options": "SAMEORIGIN" },
        },
        "https://web-2fa4-3000.prg1.zerops.app/": {
          status: 200,
          headers: { "content-type": "text/html" },
        },
      });
      assert.deepStrictEqual(yield* check(http, preview), {
        verdict: "refuses",
        header: "X-Frame-Options: SAMEORIGIN",
      });
      assert.deepStrictEqual(asked, [preview, login]);
      assert.deepStrictEqual(yield* check(http, "https://web-2fa4-3000.prg1.zerops.app/"), {
        verdict: "frames",
      });
    }),
);

// witness: apps/server/src/zerops/ZeropsFrameCheck.ts | if (next === undefined || own === undefined || !isOwnAddress(next, own)) → if (next === undefined || own === undefined)
it.effect(
  "RH-FRAMEOWN: The check fetches only the Mate's own project's addresses: another host, another project's subdomain, plain http, a port or a redirect out of the project is answered unchecked without (further) fetching; breaks: the Mate server fetches any address a client names, an open fetch into its network",
  () =>
    Effect.gen(function* () {
      const { asked, http } = pages({
        "https://app-2fa4.prg1.zerops.app/": {
          status: 301,
          headers: { location: "https://login.example.com/" },
        },
      });
      for (const url of [
        "https://example.com/",
        "https://app-9b1c.prg1.zerops.app/",
        "http://app-2fa4.prg1.zerops.app/",
        "https://app-2fa4.prg1.zerops.app:8443/",
        "https://app-2fa4.prg1.zerops.app.evil.example/",
        "http://127.0.0.1:8080/",
      ])
        assert.deepStrictEqual(yield* check(http, url), {
          verdict: "unchecked",
          reason: "not-own",
        });
      assert.deepStrictEqual(asked, []);
      assert.deepStrictEqual(yield* check(http, "https://app-2fa4.prg1.zerops.app/"), {
        verdict: "unchecked",
        reason: "left-own",
      });
      assert.deepStrictEqual(asked, ["https://app-2fa4.prg1.zerops.app/"]);
      assert.strictEqual(ownAddressesOf(undefined), undefined);
      assert.strictEqual(ownAddressesOf("http://localhost:3773"), undefined);
      assert.isTrue(isOwnAddress("https://appdev-2fa4-8000.prg1.zerops.app/admin/", own));
    }),
);

// witness: apps/server/src/zerops/frameCheck.logic.ts | if (ancestors.length > 0) { → if (ancestors.length > 99) {
it("RH-FRAMEANCESTORS: A frame-ancestors directive decides alone: a list naming the pane's origin, its wildcard host or its scheme frames though X-Frame-Options says DENY, while 'self', 'none' or another host refuses with the policy; a report-only policy and a non-HTML answer limit nothing; breaks: a page allowing Mate by CSP reads refused because of a stale X-Frame-Options", () => {
  const csp = (policy: string, xfo: Array<string> = []) =>
    framingRefusal({ ...html, xFrameOptions: xfo, contentSecurityPolicy: [policy] }, MATE);
  assert.strictEqual(
    csp("default-src 'self'; frame-ancestors https://*.prg1.zerops.app", ["DENY"]),
    null,
  );
  assert.strictEqual(csp("frame-ancestors https:"), null);
  assert.strictEqual(csp("frame-ancestors zcp-2fa4-8080.prg1.zerops.app"), null);
  assert.strictEqual(csp("frame-ancestors *"), null);
  assert.strictEqual(
    csp("frame-ancestors 'self'"),
    "Content-Security-Policy: frame-ancestors 'self'",
  );
  assert.strictEqual(
    csp("frame-ancestors 'none'"),
    "Content-Security-Policy: frame-ancestors 'none'",
  );
  assert.strictEqual(
    csp("frame-ancestors https://mate.zerops.io"),
    "Content-Security-Policy: frame-ancestors https://mate.zerops.io",
  );
  // Two policies the platform joined into one header: each must allow the frame.
  assert.strictEqual(
    csp("frame-ancestors *, frame-ancestors 'self'"),
    "Content-Security-Policy: frame-ancestors 'self'",
  );
  assert.strictEqual(
    framingRefusal({ ...html, xFrameOptions: ["ALLOW-FROM https://x.example"] }, MATE),
    null,
  );
  assert.strictEqual(
    framingRefusal({ ...html, contentType: "application/json", xFrameOptions: ["DENY"] }, MATE),
    null,
  );
});
