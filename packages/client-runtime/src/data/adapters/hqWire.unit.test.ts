import { assert, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";
import { HqError, makeHqApi } from "../../zerops/hq/client.ts";
import { hqRefusalWords } from "../../zerops/hq/refusals.ts";
import { makePlatformSignals, type PageEvent } from "../../zerops/knowledge/signals.ts";
import {
  CHANGE_LINK,
  CHANGE_PRESSES,
  DRAFT_PIN,
  MERGE_RECIPIENT,
  VERSION_PIN,
  expectedChangeRecord,
} from "../__fixtures__/hqProtocol2.ts";
import { recorded, recordedValue } from "../__fixtures__/recorded.ts";
import { settle } from "../__fixtures__/zeropsWire.ts";
import { classifyHqCall, makeHqWire } from "./hqWire.ts";

const hqAnswering = (
  status: number,
  body: unknown,
  observe: (url: string, init: RequestInit | undefined) => void = () => {},
) =>
  makeHqApi({
    address: "https://hq.invalid",
    orgId: "org",
    fetch: (url, init) => {
      observe(url, init);
      return Promise.resolve(Response.json(body, { status }));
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

const changeMetadata = (name: `change.${string}`) =>
  changeAnswer(
    "GET /api/apps/:appId/changes/:repo/:n/metadata",
    200,
    name,
    (api) => api.changeMetadata(CHANGE_LINK),
    (answer) => {
      assert(typeof answer === "object" && answer !== null && "change" in answer);
      return { ...answer, change: expectedChangeRecord(answer.change) };
    },
  );

const acceptRoute = "POST /api/apps/:appId/changes/:repo/:n/accept";
const press = { requestId: "change-press" };
const versionPress = { ...press, ...VERSION_PIN };
const accept = (api: ReturnType<typeof hqAnswering>) =>
  api.acceptRevision(CHANGE_LINK, { ...press, ...DRAFT_PIN });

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

// witness: packages/shared/src/hqChanges.ts | ready: Schema.optionalKey(Schema.Boolean), →
it(
  "AD102: The author's recorded ready Draft decodes in full, including its readiness and reviewed revision",
  changeMetadata("change.ready"),
);

// witness: packages/shared/src/hqChanges.ts | decode: withoutUnknownStandingOffers, → decode: (change) => withoutUnknownStandingOffers(change.standing?.draft?.kind === "ready" && change.may?.length === 0 ? { ...change, may: ["review"] } : change),
it(
  "AD103: A colleague's recorded ready Draft decodes in full and gains no presses",
  changeMetadata("change.colleague.draft"),
);

// witness: packages/shared/src/hqChanges.ts | reason: Schema.Literal("building"), →
it(
  "AD104: The recorded accepting Draft decodes in full, including why it is still accepting",
  changeMetadata("change.accepting"),
);

// witness: packages/shared/src/hqChanges.ts | Schema.Struct({ kind: Schema.Literal("failed"), notice: Notice }), → Schema.Struct({ kind: Schema.Literal("rule-stopped"), notice: Notice }),
it(
  "AD105: The recorded failed Draft decodes in full, including its failed standing and build",
  changeMetadata("change.failed"),
);

// witness: packages/shared/src/hqChanges.ts | note: Schema.optionalKey(Schema.String), →
it(
  "AD106: The recorded stopped Draft decodes in full and keeps the note that its build stopped",
  changeMetadata("change.stopped"),
);

// witness: packages/shared/src/hqChanges.ts | mergeCandidates: Schema.optionalKey(Schema.Array(Schema.String)), →
it(
  "AD107: The author's recorded Accepted version decodes in full and keeps the people they can ask to merge",
  changeMetadata("change.accepted"),
);

// witness: packages/shared/src/hqChanges.ts | decode: withoutUnknownStandingOffers, → decode: (change) => withoutUnknownStandingOffers(change.asks === false && change.may !== undefined ? { ...change, may: change.may.filter((press) => press !== "merge") } : change),
it(
  "AD108: A colleague's recorded Accepted version decodes in full and offers Merge even when it does not wait on them",
  changeMetadata("change.colleague.accepted"),
);

// witness: packages/shared/src/hqChanges.ts | landedOutside: Schema.optionalKey(Schema.Boolean), → landedOutside: Schema.optionalKey(Schema.Literal(true)),
it(
  "AD109: The recorded merged change decodes in full and retains how it landed",
  changeMetadata("change.merged"),
);

// witness: packages/shared/src/hqChanges.ts | acceptanceId: Schema.String, → acceptanceId: Schema.String.check(Schema.isPattern(/^acceptance-/u)),
it(
  "AD110: The recorded Accept receipt decodes in full with the Acceptance and build identities HQ issued",
  changeAnswer(acceptRoute, 202, "change.accept", accept),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | decodeChangeWrite(StopBuildReceipt, "a Stop receipt") → decodeChangeWrite(StopBuildReceipt.check(Schema.makeFilter(({ buildId }) => /^build-/u.test(buildId))), "a Stop receipt")
it(
  "AD111: The recorded Stop receipt decodes in full with the identity and outcome of the stopped build",
  changeAnswer(
    "POST /api/apps/:appId/changes/:repo/:n/stop",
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
  changeAnswer("POST /api/apps/:appId/changes/:repo/:n/rebuild", 202, "change.rebuild", (api) =>
    api.rebuildVersion(CHANGE_LINK, versionPress),
  ),
);

// witness: packages/shared/src/hqChanges.ts | mergedSha: Schema.optionalKey(Sha), →
it(
  "AD113: The recorded Merge receipt decodes in full and keeps the commit the Merge landed",
  changeAnswer("POST /api/apps/:appId/changes/:repo/:n/merge", 202, "change.merge", (api) =>
    api.mergeReviewedChange(CHANGE_LINK, versionPress),
  ),
);

// witness: packages/shared/src/hqChanges.ts | const HqAsked = Schema.Struct({ userId: Schema.String, at: Instant }); → const HqAsked = Schema.Struct({ userId: Schema.String });
it(
  "AD114: The recorded merge ask receipt decodes in full and keeps whom the author asked and when",
  changeAnswer("POST /api/apps/:appId/changes/:repo/:n/merge-ask", 200, "change.merge-ask", (api) =>
    api.askVersionMerge(CHANGE_LINK, { ...press, ...MERGE_RECIPIENT }),
  ),
);

// witness: packages/shared/src/hqChanges.ts | Schema.Struct({ asked: Schema.Null }) → Schema.Struct({ asked: HqAsked })
it(
  "AD115: The recorded Take back receipt decodes in full and explicitly clears the merge ask",
  changeAnswer(
    "DELETE /api/apps/:appId/changes/:repo/:n/merge-ask",
    200,
    "change.take-back",
    (api) => api.takeBackVersionMergeAsk(CHANGE_LINK, versionPress),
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
it("AD91: The web failure request sends its kind, any project and client build, and the surface and error only for a render failure. Other browser data stays out of operator History", async () => {
  const requests: Array<{ url: string; method: string | undefined; body: unknown }> = [];
  const api = (clientBuild?: string, status = 204, hasSession = true) =>
    makeHqApi({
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
  const render = {
    kind: "render-failed",
    surface: "route",
    error: "Cannot draw the route",
  } as const;
  await api().webFailure(render);
  await api("0.0.21+f1325c7").webFailure({ ...render, projectId: "project-1" });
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
    { url: "https://hq.invalid/api/web-failure", method: "POST", body: render },
    {
      url: "https://hq.invalid/api/web-failure",
      method: "POST",
      body: { ...render, projectId: "project-1", build: "0.0.21+f1325c7" },
    },
  ]);
});

// witness: packages/client-runtime/src/data/adapters/hqWire.ts | cause.kind !== "refused" → cause.kind === "refused"
it.effect(
  "AD12: HQ's 401 to a stream ticket asked with an ended session, as HQ sends it, when the session the account keeps is refused again, fails the socket's opening as HQ's refusal of the session, never as an outage",
  () =>
    Effect.gen(function* () {
      const refusal = recorded(
        "POST /api/stream-ticket 401",
        "mate-hq/stream-ticket.session-required",
      );
      const failure = yield* Effect.flip(
        Effect.scoped(makeHqWire(hqAnswering(401, refusal)).open(Effect.void)),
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

// witness: packages/client-runtime/src/data/adapters/hqWire.ts | cause instanceof Error ? cause.message : "HQ could not be reached." → cause instanceof Error ? `${cause.message} Reload Mate to get the current version.` : "HQ could not be reached."
it("AD122: An unreadable HQ answer passes on the read failure as reported, without offering a reload", () => {
  const error = new HqError({
    kind: "unavailable",
    code: "unreadable",
    message: "HQ returned an unreadable change.",
  });
  expect(classifyHqCall(error)).toEqual({ outcome: "transient", message: error.message });
});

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
