import { handRequests } from "@t3tools/shared/__fixtures__/changeOffers";
import { assert, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";
import { hqRequest } from "../../zerops/hq/request.ts";
import { HqError, makeHqApi } from "../../zerops/hq/client.ts";
import { hqRefusalWords } from "../../zerops/hq/refusals.ts";
import { makePlatformSignals, type PageEvent } from "../../zerops/knowledge/signals.ts";
import { CHANGE_LINK, CHANGE_PRESSES } from "../__fixtures__/hqProtocol2.ts";
import { recorded, recordedValue } from "../__fixtures__/recorded.ts";
import { settle } from "../__fixtures__/zeropsWire.ts";
import { monthSpend } from "../projections/projectSpend.ts";
import { classifyHqCall, makeHqWire } from "./hqWire.ts";

const hqAnswering = (
  status: number,
  body: unknown,
  observe: (url: string, init: RequestInit | undefined) => void = () => {},
) => hqSending(status, () => Response.json(body, { status }), observe);

/** HQ answering every call with this text as its body, or with the response given. */
const hqSending = (
  status: number,
  body: string | (() => Response),
  observe: (url: string, init: RequestInit | undefined) => void = () => {},
) =>
  makeHqApi({
    reloadRequired: () => {},
    address: "https://hq.invalid",
    orgId: "org",
    fetch: (url, init) => {
      observe(url, init);
      return Promise.resolve(typeof body === "string" ? new Response(body, { status }) : body());
    },
    accessToken: () => Promise.resolve({ token: "person", expiresAt: "2099-01-01T00:00:00Z" }),
    openSocket: () => {
      throw new Error("no socket");
    },
    now: () => 0,
    kept: {
      read: () => ({ token: "session", expiresAtMs: Number.MAX_SAFE_INTEGER }),
      keep: () => {},
      forget: () => {},
    },
  });

const changeAnswer =
  (
    route: string,
    status: number,
    name: `change.${string}`,
    read: (api: ReturnType<typeof hqAnswering>) => Promise<unknown>,
    expected: (answer: unknown) => unknown = (answer) => answer,
  ) =>
  async () => {
    const answer = recordedValue(`${route} ${status}`, `mate-hq/${name}`);
    const decoded = await read(hqAnswering(status, answer)).catch((error: unknown) => error);
    expect(decoded, name).toStrictEqual(expected(answer));
  };

/** The receipt without `asked`, the one ask older pages read, which this page does not. */
const withoutAsked = (answer: unknown) => {
  assert(typeof answer === "object" && answer !== null);
  const { asked: _asked, ...read } = answer as Record<string, unknown>;
  return read;
};

const acceptRoute = "POST /api/apps/:appId/changes/:n/accept";
const press = { requestId: "change-press" };
const versionPress = { ...press, ...handRequests.rebuild };
const accept = (api: ReturnType<typeof hqAnswering>) =>
  api.acceptRevision(CHANGE_LINK, { ...press, ...handRequests.accept });

const acceptRefusal =
  (status: 403 | 409, name: `change.accept.${string}`, refusal: { code: string; reason: string }) =>
  async () => {
    const answer = recordedValue(`${acceptRoute} ${status}`, `mate-hq/${name}`);
    expect(answer, name).toStrictEqual(refusal);
    const rejected = await accept(hqAnswering(status, answer)).then(
      () => undefined,
      (error: unknown) => error,
    );
    expect(rejected, name).toBeInstanceOf(HqError);
    expect(rejected, name).toMatchObject({ kind: "refused", status, ...refusal });
  };

// witness: packages/shared/src/hqChanges.ts | acceptanceId: Schema.String, → acceptanceId: Schema.String.check(Schema.isPattern(/^acceptance-/u)),
it(
  "AD110: The recorded Accept receipt decodes in full with the Acceptance and build identities HQ issued",
  changeAnswer(acceptRoute, 202, "change.accept", accept),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | decodeChangeWrite(StopBuildReceipt, "a Stop receipt") → decodeChangeWrite(StopBuildReceipt.check(Schema.makeFilter(({ buildId }) => /^build-/u.test(buildId))), "a Stop receipt")
it(
  "AD111: The recorded Stop receipt decodes in full with the identity and outcome of the stopped build",
  changeAnswer(
    "POST /api/apps/:appId/changes/:n/stop",
    200,
    "change.stop",
    (api) => api.stopPreviewBuild(CHANGE_LINK, { ...press, ...CHANGE_PRESSES.stop.pin }),
    // Who stopped the build is read from the change's own build, never from this receipt.
    (answer) => {
      assert(typeof answer === "object" && answer !== null);
      const { stoppedBy: _stoppedBy, ...read } = answer as Record<string, unknown>;
      return read;
    },
  ),
);

// witness: packages/shared/src/hqChanges.ts | Schema.Struct({ buildId: Schema.String }) → Schema.Struct({ buildId: Schema.String.check(Schema.isPattern(/^build-/u)) })
it(
  "AD112: The recorded Rebuild receipt decodes in full with the new build identity HQ issued",
  changeAnswer("POST /api/apps/:appId/changes/:n/rebuild", 202, "change.rebuild", (api) =>
    api.rebuildVersion(CHANGE_LINK, versionPress),
  ),
);

// witness: packages/shared/src/hqChanges.ts | MergeAsksReceipt = Schema.Struct({ mergeAsks: Schema.Array(HqMergeAsk) }); → MergeAsksReceipt = Schema.Struct({ mergeAsks: Schema.Array(Schema.Struct({ userId: Schema.String })) });
it(
  "AD114: The recorded merge ask receipt decodes in full and keeps whom the reader asked and when",
  changeAnswer(
    "POST /api/apps/:appId/changes/:n/merge-ask",
    200,
    "change.merge-ask",
    (api) => api.askVersionMerge(CHANGE_LINK, { ...press, ...handRequests.ask }),
    withoutAsked,
  ),
);

// witness: packages/shared/src/hqChanges.ts | MergeAsksReceipt = Schema.Struct({ mergeAsks: Schema.Array(HqMergeAsk) }); → MergeAsksReceipt = Schema.Struct({ mergeAsks: Schema.Array(HqMergeAsk).check(Schema.isMinLength(1)) });
it(
  "AD115: The recorded Take back receipt decodes in full and explicitly clears the merge ask",
  changeAnswer(
    "DELETE /api/apps/:appId/changes/:n/merge-ask",
    200,
    "change.take-back",
    (api) => api.takeBackVersionMergeAsk(CHANGE_LINK, { ...press, basis: "take-back" }),
    withoutAsked,
  ),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | const code = refusal?.code ?? `http_${response.status}`; → const code = refusal?.code === "revision_moved" ? "conflict" : refusal?.code ?? `http_${response.status}`;
it(
  "AD116: The recorded moved revision refusal keeps revision_moved as both code and reason",
  acceptRefusal(409, "change.accept.revision-moved", {
    code: "revision_moved",
    reason: "revision_moved",
  }),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | const code = refusal?.code ?? `http_${response.status}`; → const code = refusal?.code === "forbidden" ? refusal.reason ?? "forbidden" : refusal?.code ?? `http_${response.status}`;
it(
  "AD117: The recorded forbidden Accept keeps its forbidden code and the reason not_your_change",
  acceptRefusal(403, "change.accept.forbidden", { code: "forbidden", reason: "not_your_change" }),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | "/api/operator/exchanges" → "/api/operator-support/exchanges"
it("AD88: Operator sign-in asks HQ's operator exchange route with the session bearer and no body, and only a readable exchange can be posted back", async () => {
  const requests: Array<{ url: string; init: RequestInit | undefined }> = [];
  const observe = (url: string, init: RequestInit | undefined) => requests.push({ url, init });
  const api = hqAnswering(
    201,
    { exchange: "one-use-code", expiresAt: "2030-01-01T00:00:00Z" },
    observe,
  );

  expect((await api.operatorExchange()).exchange).toBe("one-use-code");
  expect(requests).toHaveLength(1);
  expect(requests[0]?.url).toBe("https://hq.invalid/api/operator/exchanges");
  expect(requests[0]?.init?.method).toBe("POST");
  expect(new Headers(requests[0]?.init?.headers).get("Authorization")).toBe("Bearer session");
  expect(requests[0]?.init?.body).toBeUndefined();

  let malformed: unknown;
  try {
    await hqAnswering(201, { expiresAt: "2030-01-01T00:00:00Z" }).operatorExchange();
  } catch (error) {
    malformed = error;
  }
  expect(malformed).toMatchObject({ code: "unreadable" });

  const refused: Array<{ url: string; init: RequestInit | undefined }> = [];
  await expect(
    hqAnswering(401, { code: "session_required" }, (url, init) =>
      refused.push({ url, init }),
    ).operatorExchange(),
  ).rejects.toMatchObject({ code: "session_required", status: 401 });
  expect(refused).toHaveLength(1);
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | ...(build === undefined ? {} : { build }) → build: input[DOOR_BUILD_KEY]
it("AD91: The web failure request sends its kind, any project and client build, and for a browser error its source, name, place and route in the project's stead. Other browser data never leaves the page", async () => {
  const requests: Array<{ url: string; method: string | undefined; body: unknown }> = [];
  const api = (clientBuild?: string, status = 204, hasSession = true) =>
    makeHqApi({
      reloadRequired: () => {},
      address: "https://hq.invalid",
      orgId: "org",
      ...(clientBuild === undefined ? {} : { clientBuild }),
      fetch: async (url, init) => {
        requests.push({ url, method: init?.method, body: JSON.parse(String(init?.body)) });
        return status === 204
          ? new Response(null, { status })
          : Response.json({ code: "session_required" }, { status });
      },
      accessToken: () => Promise.reject(new Error("no door")),
      openSocket: () => {
        throw new Error("no socket");
      },
      now: () => 0,
      ...(hasSession
        ? {
            kept: {
              read: () => ({ token: "session", expiresAtMs: Number.MAX_SAFE_INTEGER }),
              keep: () => {},
              forget: () => {},
            },
          }
        : {}),
    });
  const report = {
    projectId: "project-1",
    kind: "opening-deadline",
    surface: "route",
    error: "private",
    extra: "private",
  } as const;
  await api("0.0.21+f1325c7").webFailure(report);
  await api().webFailure(report);
  await api("invalid/build").webFailure(report);
  await expect(api(undefined, 401).webFailure(report)).rejects.toBeInstanceOf(HqError);
  await expect(api(undefined, 204, false).webFailure(report)).rejects.toBeInstanceOf(HqError);
  const met = {
    kind: "browser-error",
    source: "render",
    name: "TypeError",
    place: "index-Cv0REFxQ.js:1:204",
    route: "/_chat/mate/$projectId",
  } as const;
  const more = { ...met, projectId: "project-1", message: "private" };
  await api("0.0.21+f1325c7").webFailure(more);
  expect(requests).toEqual([
    {
      url: "https://hq.invalid/api/web-failure",
      method: "POST",
      body: { projectId: "project-1", kind: "opening-deadline", build: "0.0.21+f1325c7" },
    },
    {
      url: "https://hq.invalid/api/web-failure",
      method: "POST",
      body: { projectId: "project-1", kind: "opening-deadline" },
    },
    {
      url: "https://hq.invalid/api/web-failure",
      method: "POST",
      body: { projectId: "project-1", kind: "opening-deadline" },
    },
    {
      url: "https://hq.invalid/api/web-failure",
      method: "POST",
      body: { projectId: "project-1", kind: "opening-deadline" },
    },
    {
      url: "https://hq.invalid/api/web-failure",
      method: "POST",
      body: { ...met, build: "0.0.21+f1325c7" },
    },
  ]);
});

// witness: packages/client-runtime/src/data/adapters/hqWire.ts | cause.kind !== "refused" → cause.kind === "refused"
it.effect(
  "AD12: HQ's 401 to a read, as HQ sends it, when the session the account keeps is refused again, fails the read as HQ's refusal of the session, never as an outage",
  () =>
    Effect.gen(function* () {
      const refusal = recorded(
        "POST /api/stream-ticket 401",
        "mate-hq/stream-ticket.session-required",
      );
      const failure = yield* Effect.flip(
        Effect.asVoid(makeHqWire(hqAnswering(401, refusal)).liveWorkPage!("x")),
      );
      expect(failure).toMatchObject({ outcome: "definitive-refusal", code: "session_required" });
    }),
);

// witness: packages/client-runtime/src/data/adapters/wireWake.ts | (signal.cause === "sleep" || signal.cause === "resume" || signal.cause === "online")) → (signal.cause === "shown" || signal.cause === "resume" || signal.cause === "online"))
it.effect(
  "AD130: A 20 s tab switch leaves HQ's silent segment open and a visible sleep wake closes it immediately as transient",
  () =>
    Effect.gen(function* () {
      let clocks = { wall: 0, mono: 0 };
      let pageEvent: (event: PageEvent) => void = () => {};
      const signals = makePlatformSignals({
        hidden: () => false,
        online: () => true,
        now: () => clocks,
        listen: (hear) => {
          pageEvent = hear;
          return () => {
            pageEvent = () => {};
          };
        },
      });
      let closed = false;
      const wire = makeHqWire(
        {
          openScopeSocket: async (on) => {
            on.open();
            return {
              send: () => {},
              close: () => {
                closed = true;
              },
            };
          },
        },
        signals.listen,
      );
      const opened = yield* Deferred.make<void>();
      const segment = yield* Effect.forkChild(
        Effect.scoped(
          Effect.gen(function* () {
            const { messages } = yield* wire.open(Effect.void);
            yield* Deferred.succeed(opened, undefined);
            yield* Stream.runDrain(messages);
          }),
        ),
      );
      yield* Deferred.await(opened);
      pageEvent({ type: "tick" });
      pageEvent({ type: "visibility", hidden: true });
      clocks = { wall: 20_000, mono: 20_000 };
      pageEvent({ type: "visibility", hidden: false });
      pageEvent({ type: "focus" });
      pageEvent({ type: "tick" });
      yield* settle;
      expect(closed).toBe(false);
      expect(segment.pollUnsafe()).toBeUndefined();

      clocks = { wall: 140_000, mono: 20_000 };
      pageEvent({ type: "tick" });
      yield* settle;
      expect(closed).toBe(true);
      expect(yield* Effect.flip(Fiber.join(segment))).toMatchObject({ outcome: "transient" });
    }),
);

// witness: packages/shared/src/hqStream.ts | if (code === HQ_STREAM_RELOAD_CLOSE.code) → if (code === -1)
it.effect(
  "AD-RELOAD: The structure socket names the web's wire generation, and HQ's reload-required close asks the page to reload once and refuses the stream rather than reconnecting; breaks: an older tab HQ no longer serves reconnects in a loop and never loads the build HQ serves",
  () =>
    Effect.gen(function* () {
      const urls: Array<string> = [];
      let reloads = 0;
      const api = makeHqApi({
        reloadRequired: () => {
          reloads += 1;
        },
        address: "https://hq.invalid",
        orgId: "org",
        fetch: () => Promise.reject(new Error("no request")),
        accessToken: () => Promise.resolve({ token: "person", expiresAt: "2099-01-01T00:00:00Z" }),
        openSocket: (url, _protocols, on) => {
          urls.push(url);
          queueMicrotask(() => {
            on.open();
            on.close(4426);
          });
          return { send: () => {}, close: () => {} };
        },
        now: () => 0,
        kept: {
          read: () => ({ token: "session", expiresAtMs: Number.MAX_SAFE_INTEGER }),
          keep: () => {},
          forget: () => {},
        },
      });
      const failure = yield* Effect.flip(
        Effect.scoped(
          Effect.gen(function* () {
            const { messages } = yield* makeHqWire(api).open(Effect.void);
            yield* Stream.runDrain(messages);
          }),
        ),
      );
      expect(urls).toEqual(["wss://hq.invalid/api/structure/ws?wire=21&pack=gzip"]);
      expect(reloads).toBe(1);
      expect(failure).toMatchObject({ outcome: "definitive-refusal", code: "reload_required" });
    }),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | if (!opened) return never(); → if (!opened) return on.close(code);
it.effect(
  "AD-TICKET-BACK: Where a connection with the session never opens, the same opening goes by a ticket and tells HQ so; breaks: a person whose network refuses the connection's protocol list signs in to a page that never fills",
  () =>
    Effect.gen(function* () {
      const urls: Array<string> = [];
      const api = makeHqApi({
        reloadRequired: () => {},
        address: "https://hq.invalid",
        orgId: "org",
        fetch: () => Promise.resolve(Response.json({ ticket: "t 1", expiresIn: 60 })),
        accessToken: () => Promise.reject(new Error("no door")),
        openSocket: (url, protocols, on) => {
          urls.push(url);
          queueMicrotask(() => {
            if (protocols.length > 0) return on.close(1006);
            on.open();
            on.message("v1");
            on.close(4410);
          });
          return { send: () => {}, close: () => {} };
        },
        now: () => 0,
        kept: {
          read: () => ({ token: "session", expiresAtMs: Number.MAX_SAFE_INTEGER }),
          keep: () => {},
          forget: () => {},
        },
      });
      const heard: Array<string> = [];
      yield* Effect.exit(
        Effect.scoped(
          Effect.gen(function* () {
            const { messages } = yield* makeHqWire(api).open(Effect.void);
            yield* Stream.runForEach(messages, (text) => Effect.sync(() => heard.push(text)));
          }),
        ),
      );
      expect(heard).toEqual(["v1"]);
      expect(urls).toEqual([
        "wss://hq.invalid/api/structure/ws?wire=21&pack=gzip",
        "wss://hq.invalid/api/structure/ws?ticket=t+1&after=session&wire=21&pack=gzip",
      ]);
    }),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | const opened = early ?? (await enterDoor(undefined, check !== null)); → const opened = await enterDoor(undefined, check !== null);
it.effect(
  "AD-DOOR-TAKEN: A client whose page passed HQ's door while the app loaded signs in with that session, keeps it, and takes the socket opened with it: it asks no door and opens no socket of its own; breaks: every new browser signs in to HQ twice and waits for the second",
  () =>
    Effect.gen(function* () {
      const asked: Array<string> = [];
      const kept: Array<string> = [];
      const door = { session: "s1", expiresAt: "2099-01-01T00:00:00Z", orgId: "org" };
      const api = makeHqApi({
        reloadRequired: () => {},
        address: "https://hq.invalid",
        orgId: "org",
        fetch: (url) => {
          asked.push(String(url));
          return Promise.resolve(Response.json({ ...door, session: "s2" }));
        },
        accessToken: () => Promise.resolve({ token: "person", expiresAt: door.expiresAt }),
        openSocket: (url) => {
          asked.push(url);
          return { send: () => {}, close: () => {} };
        },
        openedAhead: {
          enter: (orgId) => Promise.resolve(orgId === "org" ? door : null),
          take: (session, on) => {
            queueMicrotask(() => {
              on.open();
              on.message(`opened with ${session}`);
              on.close(4410);
            });
            return { send: () => {}, close: () => {} };
          },
          release: () => {},
        },
        now: () => 0,
        kept: {
          read: () => null,
          keep: (session) => void kept.push(session.token),
          forget: () => {},
        },
      });
      const heard: Array<string> = [];
      yield* Effect.exit(
        Effect.scoped(
          Effect.gen(function* () {
            const { messages } = yield* makeHqWire(api).open(Effect.void);
            yield* Stream.runForEach(messages, (text) => Effect.sync(() => heard.push(text)));
          }),
        ),
      );
      expect({ heard, asked, kept }).toEqual({
        heard: ["opened with s1"],
        asked: [],
        kept: ["s1"],
      });
    }),
);

// witness: packages/client-runtime/src/data/adapters/hqWire.ts | const message = failureWords(cause, "The connection failed."); → const message = `${failureWords(cause, "The connection failed.")} Reload Mate to get the current version.`;
it("AD122: An unreadable HQ answer passes on the read failure as reported, without offering a reload", () => {
  const error = new HqError({
    kind: "unavailable",
    code: "unreadable",
    message: "HQ returned an unreadable change.",
  });
  expect(classifyHqCall(error)).toEqual({ outcome: "transient", message: error.message });
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | json: () => response.json().catch(lost), → json: () => response.json().catch(unreadable("an answer")),
it.effect(
  "AD-CUT-ANSWER: An answer of HQ cut on its way is a read to ask again on every read, and only a whole answer in another shape is a disagreement; breaks: a menu, a change or Put live stays off for good and tells the person that HQ or their Mate needs an update",
  () =>
    Effect.gen(function* () {
      const link = { appId: "app", repo: "api", number: 1 } as never;
      const reads: Record<string, (api: ReturnType<typeof hqAnswering>) => Promise<unknown>> = {
        "the menu's structure": (api) => api.structure(),
        "a change": (api) => api.changeMetadata(link),
        "a release's plan": (api) =>
          api.reviewRelease("app", { tag: "v0.1.0", groupHead: "a".repeat(40), entries: [] }),
        "a project's work": (api) => api.liveWorkPage("/api/apps/app/work"),
        "the Slack app's manifest": (api) => api.slackManifest(),
      };
      for (const [what, read] of Object.entries(reads)) {
        const error = yield* Effect.promise(() =>
          read(hqSending(200, '{"items":[{"id":')).then(
            () => undefined,
            (cause: unknown) => cause,
          ),
        );
        expect(classifyHqCall(error), what).toEqual({
          outcome: "transient",
          message: "The connection failed.",
        });
      }
      const other = yield* Effect.promise(() =>
        reads["a release's plan"]!(hqSending(200, '{"operations":7}')).catch(
          (cause: unknown) => cause,
        ),
      );
      expect(classifyHqCall(other)).toMatchObject({
        outcome: "definitive-refusal",
        code: "unreadable",
      });
    }),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | if (write) return uncertain(); → if (write && cause === null) return uncertain();
it.effect(
  "AD-CUT-WRITE: A write whose answer was cut, taken or refused, is sent once and ends uncertain; breaks: a press HQ carried out reads as failed, or is made twice",
  () =>
    Effect.gen(function* () {
      const cutRefusal = () =>
        new Response(
          new ReadableStream({ start: (body) => body.error(new TypeError("network error")) }),
          { status: 409 },
        );
      for (const answer of ['{"did":{"tag":"v0.1', cutRefusal]) {
        const sent: string[] = [];
        const api = hqSending(200, answer, (url, init) => {
          if (init?.method === "POST") sent.push(url);
        });
        const error = yield* Effect.promise(() =>
          api
            .releaseSeen("app", { requestId: "r1", basis: "r1.x" })
            .catch((cause: unknown) => cause),
        );
        expect(error).toMatchObject({ kind: "uncertain" });
        expect(sent).toHaveLength(1);
      }
    }),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | { zerops: refusal.zerops } : {} → {} : {}
it.effect(
  "AD85: A call Zerops refused, as HQ answers it, reaches the person as Zerops' own sentence, as the refusal's kind where Zerops sent no sentence, and as HQ's own words where HQ carried no answer of Zerops'; breaks: a person whose organization lacks credit reads that HQ refused or is not answering, and never what Zerops said",
  () =>
    Effect.gen(function* () {
      // The spec's example of a refused request (mate-hq spec/protocol.md, Zerops' answer).
      const zerops = {
        words: "Client not found.",
        status: 404,
        error: { code: "clientNotFound", message: "Client not found." },
        request: null,
      };
      const refusal = { code: "zerops_refused", reason: "not_found" };
      // The write's rejection, or null where HQ's refusal never reached it.
      const refusedWith = (body: unknown) =>
        Effect.promise(() =>
          hqAnswering(403, body)
            .deleteBirth("app", { id: "deletion" })
            .then(
              () => null,
              (cause: unknown) => cause,
            ),
        );
      const errors = [
        yield* refusedWith({ ...refusal, zerops }),
        yield* refusedWith({ ...refusal, zerops: { ...zerops, words: null } }),
        yield* refusedWith(refusal),
        yield* refusedWith({ ...refusal, zerops: "garbled" }),
      ];
      for (const error of errors) {
        expect(error).toBeInstanceOf(HqError);
        expect(error).toMatchObject({
          kind: "refused",
          code: "zerops_refused",
          reason: "not_found",
        });
      }
      const [said, unsaid, carried, garbled] = errors.map((error) => (error as HqError).message);
      expect(said).toContain("Client not found.");
      expect(said).not.toEqual(carried);
      expect(unsaid).toContain("not_found");
      expect(unsaid).not.toContain("Client not found.");
      expect(carried).toEqual(hqRefusalWords(refusal));
      expect(garbled).toEqual(carried);
    }),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts |         needs: refusal?.needs, →         needs: undefined,
it.effect(
  "AD-HALFMERGED: An Update HQ holds for a half merged change reaches the account with the change's number and HQ's names of what it adds; breaks: the Stage says a change waits and offers no way to it",
  () =>
    Effect.gen(function* () {
      const error = yield* Effect.promise(() =>
        hqAnswering(409, {
          code: "conflict",
          reason: "change_half_merged",
          change: 41,
          needs: ["MAIL_FROM"],
        })
          .updateStage("app", "demo")
          .catch((cause: unknown) => cause),
      );
      expect(error).toMatchObject({ kind: "refused", reason: "change_half_merged", change: 41 });
      expect((error as HqError).message).toContain("it adds MAIL_FROM");
    }),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts |         stays: refusal?.stays, →         stays: undefined,
it.effect(
  "AD-JOINEDREPO: A repository HQ keeps for an open change reaches the account with that change's number, the repository and the one that stays; breaks: the refusal names no change, or its whole answer is unread",
  () =>
    Effect.gen(function* () {
      const error = yield* Effect.promise(() =>
        hqAnswering(409, {
          code: "conflict",
          reason: "in_use:open_change",
          repo: "mailer",
          stays: "storefront",
          change: { number: 41, title: "Send the receipts" },
        })
          .updateStage("app", "demo")
          .catch((cause: unknown) => cause),
      );
      expect(error).toMatchObject({ kind: "refused", reason: "in_use:open_change", change: 41 });
      expect((error as HqError).message).toContain("change #41 is open in it and in storefront");
    }),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts |         ({ rollout }) => rollout, →         () => undefined,
it.effect(
  "AD-UPDATEROLLOUT: A Stage's Update answers the rollout HQ handed it over to, and one this version cannot read stays an Update made; breaks: a waiting Update says nothing, or one HQ took reads as failed",
  () =>
    Effect.gen(function* () {
      const rollout = { jobs: [], note: null, planned: false, rollout: "9" };
      const read = (body: unknown) =>
        Effect.promise(() => hqAnswering(200, body).updateStage("app", "demo"));
      expect(yield* read({ stage: {}, rollout })).toEqual(rollout);
      expect(yield* read({ stage: {}, rollout: { jobs: "none" } })).toBeUndefined();
    }),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | prepared ? "prepared=1&" : "" → prepared ? "" : "prepared=1&"
it.effect(
  "AD-REVIEW-WIRE: Only the read ahead accepts a prepared plan and both reads keep the time Production was read",
  () =>
    Effect.gen(function* () {
      const readAt = "2026-01-02T03:04:05Z";
      const paths: string[] = [];
      const api = hqAnswering(
        200,
        {
          candidateKey: "candidate",
          readAt,
          hash: "a".repeat(64),
          vault: { state: "known", gaps: [] },
          operations: [],
          tags: [],
        },
        (url) => paths.push(new URL(url).search),
      );
      const review = makeHqWire(api).releaseReview!;
      for (const ahead of [true, false]) {
        const plan = yield* review(
          {
            appId: "app",
            request: {
              candidateKey: "candidate",
              tag: "v1.0.0",
              groupHead: "a".repeat(40),
              entries: [],
            },
          },
          ahead,
        );
        expect(plan.readAt).toBe(readAt);
      }
      expect(paths).toEqual(["?prepared=1&basis=1", "?basis=1"]);
    }),
);

const caught = (error: unknown) => error;

// Written by hand from the settlement contract until the recorded answers arrive.
const settlements = [
  { became: "done", committed: [{ scope: { kind: "app-work", appId: "app" }, cursor: "12" }] },
  { became: "done" },
  { became: "refused", code: "conflict", reason: "revision_moved" },
  { became: "refused", code: "conflict" },
  { became: "never_arrived", code: "never_arrived", reason: "never_arrived" },
];

// witness: packages/shared/src/hqStream.ts | code === "never_arrived" && reason === "never_arrived" → code === "never_arrived"
it("AD-SETTLE: A settlement keeps positions and safe refusal words and requires a complete closure", async () => {
  const signal = new AbortController().signal;
  for (const body of settlements) {
    const requests: unknown[] = [];
    const api = hqAnswering(200, body, (url, init) =>
      requests.push([url, init?.method, init?.body]),
    );
    expect(await api.settlePress("a/b", signal)).toEqual(body);
    expect(requests).toEqual([
      ["https://hq.invalid/api/presses/settle", "POST", JSON.stringify({ requestId: "a/b" })],
    ]);
  }
  for (const body of [
    { became: "never_arrived", code: "never_arrived" },
    { became: "later" },
    { became: "done", committed: [{ scope: { kind: "navigation" }, cursor: "-1" }] },
    { became: "refused" },
  ])
    expect(await hqAnswering(200, body).settlePress("id", signal).catch(caught)).toBeInstanceOf(
      HqError,
    );
  expect(
    await hqSending(200, '{"became":"done"').settlePress("id", signal).catch(caught),
  ).toBeInstanceOf(HqError);
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | if (response.ok) return answerOf(response, write); → if (response.ok || response.status === 404) return answerOf(response.status === 404 ? new Response(response.body) : response, write);
it("AD-SETTLEOLD: A missing settlement route gives no outcome", async () => {
  const { signal } = new AbortController();
  expect(
    await hqAnswering(404, settlements.at(-1)).settlePress("id", signal).catch(caught),
  ).toMatchObject({ status: 404 });
});

// witness: packages/client-runtime/src/zerops/hq/request.ts | headers.set("X-HQ-Wire", String(HQ_WIRE_NUMBER)); → headers.append("X-HQ-Wire", String(HQ_WIRE_NUMBER));
it("AD-HQWIRE: Each ordinary HQ request says this build's number once across renewal, retry and upload", async () => {
  const asks: RequestInit[] = [];
  const api = makeHqApi({
    address: "https://hq.invalid",
    orgId: "org",
    now: () => 0,
    reloadRequired: () => {},
    openSocket: () => {
      throw new Error("No socket");
    },
    accessToken: async () => ({ token: "a", expiresAt: "2099-01-01T00:00:00Z" }),
    fetch: async (url, init) => {
      asks.push(init!);
      if (url.endsWith("/door"))
        return Response.json({ session: "s", expiresAt: "2099-01-01T00:00:00Z" });
      if (asks.length === 3) return Response.json({ code: "session_required" }, { status: 401 });
      return Response.json({ became: "done" });
    },
  });
  const signal = new AbortController().signal;
  await api.settlePress("1", signal);
  await api.settlePress("2", signal);
  await api.publishArtifact("app", { files: [] }).catch(() => undefined);
  expect(asks.at(-1)?.body).toBeInstanceOf(FormData);
  expect(asks.map((init) => new Headers(init.headers).get("X-HQ-Wire"))).toEqual(
    Array(6).fill("21"),
  );
  expect(asks.every((init) => init.redirect === "error")).toBe(true);
  expect(
    new Headers(hqRequest({ headers: new Headers({ "x-hq-wire": "1" }) }).headers).get("X-HQ-Wire"),
  ).toBe("21");
});

const limits = {
  minutes: 25,
  model: "v1",
  costUsd: null,
  monthlyBudgetUsd: 4,
  spentThisMonthUsd: 4,
};

// witness: packages/client-runtime/src/zerops/hq/client.ts | if (cause instanceof HqError && cause.taskLimits !== undefined) return cause.taskLimits; → if (cause instanceof HqError && cause.status === 200 && cause.taskLimits !== undefined) return cause.taskLimits;
it("AD-LIMIT: Only a forbidden limits read gives the model, minutes and budget stop without amounts", async () => {
  for (const budgetReached of [true, false]) {
    const safe = { minutes: 25, model: "v1", budgetReached };
    const api = hqAnswering(403, {
      code: "forbidden",
      ...(budgetReached ? safe : { ...limits, budgetReached }),
    });
    const answer = api.taskLimits();
    expect(await answer.catch(caught)).toStrictEqual(safe);
    expect(monthSpend(await answer)).toStrictEqual({
      spent: null,
      budget: null,
      share: undefined,
      left: null,
      reached: budgetReached,
    });
    await expect(api.setTaskLimits({ minutes: 25 })).rejects.toMatchObject({ code: "forbidden" });
  }
});

// witness: packages/shared/src/hqIntake.ts | spentThisMonthUsd: Schema.Number, → spentThisMonthUsd: Schema.Number, budgetReached: Schema.Boolean,
it("AD-OLD: A successful limits read still gives the full amounts without a budget stop field", async () => {
  expect(await hqAnswering(200, limits).taskLimits().catch(caught)).toStrictEqual(limits);
});

// witness: packages/client-runtime/src/zerops/hq/accessEnded.ts | case "forbidden": → case "forbidden": return "session-ended";
it("AD-DENIED: A denied limits read without complete facts leaves the session signed in", async () => {
  for (const body of [
    { code: "forbidden" },
    { code: "forbidden", minutes: 25, budgetReached: true },
    { code: "forbidden", minutes: 25, model: "v1", budgetReached: "true" },
  ]) {
    const paths: string[] = [];
    const api = hqAnswering(403, body, (url) => paths.push(new URL(url).pathname));
    await expect(api.taskLimits()).rejects.toMatchObject({ code: "forbidden" });
    expect(paths).toEqual(["/api/org/task-limits"]);
  }
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | { cache: "no-cache" as const } → { cache: "default" as const }
it("AD-PJ-CACHE: Only the Stage setup blob revalidates a browser copy that can predate service facts", async () => {
  const path = "3 — Stage/import.yaml";
  const blob = {
    path,
    blobSha: "79b2c1b70417aebe89fb5c55ee10241c8049658a",
    size: 49,
    binary: false,
    content: "services: [{hostname: cache, type: 'valkey@7.2'}]",
    truncated: false,
    tierFacts: {
      services: [
        { hostname: "cache", type: "valkey@7.2", role: "managed", available: false, copies: 1 },
      ],
      corePackage: "LIGHT",
    },
  };
  const caches: Array<RequestCache | undefined> = [];
  const api = hqAnswering(200, blob, (_, init) => caches.push(init?.cache));
  const sha = "a".repeat(40);
  const answer = await api.gitBrowse("blob", "app", "group", { sha, path });
  await api.gitBrowse("blob", "app", "group", { sha, path: "README.md" });
  await api.gitBrowse("blob", "app", "api", { sha, path });
  expect(caches).toEqual(["no-cache", undefined, undefined]);
  expect(answer).toEqual(blob);
});
