import { assert, expect, it } from "@effect/vitest";
import {
  ProviderInstanceId,
  defaultInstanceIdForDriver,
  ProviderDriverKind,
  type ServerProvider,
  SessionSubject,
  type SpiEvent,
  type ZeropsAgentAuth,
  type ZeropsAgentAuthSnapshot,
  WS_METHODS,
  ZeropsAgentLoginError,
  ZeropsUserId,
  zeropsSubjectOf,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PlatformError from "effect/PlatformError";
import * as Ref from "effect/Ref";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { HttpClient, HttpClientResponse } from "effect/http";
import * as TestClock from "effect/testing/TestClock";
import * as SqlClient from "effect/sql/SqlClient";

import {
  parseClaudeAuthStatus,
  verifyAgentAuth,
  type AgentAuthProbeOutcome,
  type AgentAuthProbeSpawn,
} from "../ZeropsAgentAuthVerify.ts";
import {
  markSignedIn,
  planClearSignedIn,
  planMarkSignedIn,
  ZeropsAgentFlagError,
  type ServiceEnvRow,
} from "../ZeropsAgentFlag.ts";
import { makeEngineWorld, mate } from "../../engine/testing/pump/engineWorld.ts";
import { resolveZeropsEnvironment } from "../ZeropsEnvironment.ts";
import type { MateLogin } from "../ZeropsLogins.ts";
import { BY_SERVER } from "../loginActs.ts";
import * as ZeropsMateKeyModule from "../ZeropsMateKey.ts";
import {
  make,
  type SignOutTarget,
  goneFor,
  stopSessionsOnEngine,
  type ZeropsSignOutOptions,
} from "../ZeropsSignOut.ts";
import { registerZeropsRpc, type RegisterZeropsRpcDeps } from "../registerZeropsRpc.ts";
import { overlayZeropsAgentAuth } from "../zeropsAgentProviderOverlay.ts";
import { turnAuthFailure } from "../zeropsTurnAuthFailure.ts";
import { ZEROPS_AGENT_LOGIN_HANDLERS } from "../zeropsAgentLoginHandlers.ts";
import { matchAuthUrl, parseTerminalOutput } from "../zeropsAgentLoginOutputParser.ts";
import { stallLoginAction, stepLoginOutput } from "../zeropsAgentLoginWalker.ts";
import grokBuildLogin from "./grokBuildLogin.fixture.json" with { type: "json" };

/** A refusal's `reason`, or `undefined` when the call succeeded. */
const refusalReason = <A, E extends { readonly reason: string }>(result: Result.Result<A, E>) =>
  Result.isFailure(result) ? result.failure.reason : undefined;

/** A fake Zerops API's view of a request body. */
const decodeUnknownJson = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown));

// witness: apps/server/src/zerops/ZeropsAgentAuthVerify.ts |   if (typeof loggedIn !== "boolean") { →   if (loggedIn === undefined) {
it("ZS1: Claude's own status check counts as signed in only for a JSON object whose `loggedIn` is true and as signed out only for false; empty, unparsable, array or non-boolean output is unknown, and surrounding whitespace is ignored", () => {
  for (const [stdout, expected] of [
    ['{"loggedIn":true,"authMethod":"claude.ai"}', "authenticated"],
    ['{"loggedIn":false,"authMethod":"none"}', "unauthenticated"],
    ["", "unknown"],
    ["not json at all", "unknown"],
    ['{"authMethod":"claude.ai"}', "unknown"],
    ['{"loggedIn":"yes"}', "unknown"],
    ["[1,2,3]", "unknown"],
    ['\n  {"loggedIn":true}  \n', "authenticated"],
  ] as const) {
    expect(parseClaudeAuthStatus(stdout)).toBe(expected);
  }
});

// witness: apps/server/src/zerops/ZeropsAgentAuthVerify.ts | outcome.timedOut || outcome.reason ? "unknown" → outcome.reason ? "unknown"
it.effect(
  "ZS2: A Claude login check runs `claude auth status` once as an argument list, and one that timed out is unknown with a reason even when its output says signed in",
  () =>
    Effect.gen(function* () {
      for (const [answer, expected] of [
        [
          { stdout: '{"loggedIn":true,"authMethod":"claude.ai"}', stderr: "", code: 0 },
          { status: "authenticated", reasoned: false },
        ],
        [
          { stdout: '{"loggedIn":true}', stderr: "", code: 0, timedOut: true },
          { status: "unknown", reasoned: true },
        ],
      ] as const satisfies ReadonlyArray<
        readonly [AgentAuthProbeOutcome, { status: string; reasoned: boolean }]
      >) {
        const calls: Array<{ command: string; args: ReadonlyArray<string> }> = [];
        const spawn: AgentAuthProbeSpawn = (command, args) => {
          calls.push({ command, args });
          return Effect.succeed(answer);
        };
        const result = yield* verifyAgentAuth("claude-code", {
          spawn,
          codexAccount: Effect.die("a Claude check asked Codex"),
          grokSignIn: Effect.die("a Claude check asked Grok Build"),
        });
        expect(result.status).toBe(expected.status);
        expect(result.reason !== undefined).toBe(expected.reasoned);
        expect(calls).toEqual([{ command: "claude", args: ["auth", "status"] }]);
      }
    }),
);

// witness: apps/server/src/zerops/ZeropsAgentFlag.ts |   if (!existing.sensitive && existing.content === "true") { →   if (existing.content === "true") {
it("ZS3: Marking an agent signed in creates its flag row when absent, leaves a readable row reading true, and replaces a row holding any other value or marked sensitive; another agent's row is never considered", () => {
  const row = (over: Partial<ServiceEnvRow>): ServiceEnvRow => ({
    id: "row-id",
    key: "SOME_KEY",
    content: "value",
    sensitive: false,
    ...over,
  });
  assert.deepStrictEqual(planMarkSignedIn([], "claude-code"), { action: "create" });
  assert.deepStrictEqual(
    planMarkSignedIn(
      [row({ key: "ZCP_AGENT_OAUTH_CLAUDE_CODE", content: "true", sensitive: false })],
      "claude-code",
    ),
    { action: "noop" },
  );
  assert.deepStrictEqual(
    planMarkSignedIn(
      [row({ id: "old", key: "ZCP_AGENT_OAUTH_CLAUDE_CODE", content: "false", sensitive: false })],
      "claude-code",
    ),
    { action: "recreate", deleteId: "old" },
  );
  assert.deepStrictEqual(
    planMarkSignedIn(
      [row({ id: "old", key: "ZCP_AGENT_OAUTH_CLAUDE_CODE", content: "true", sensitive: true })],
      "claude-code",
    ),
    { action: "recreate", deleteId: "old" },
  );
  assert.deepStrictEqual(
    planMarkSignedIn(
      [row({ key: "ZCP_AGENT_OAUTH_CODEX", content: "true", sensitive: false })],
      "claude-code",
    ),
    { action: "create" },
  );
});

// witness: apps/server/src/zerops/ZeropsAgentFlag.ts | authTypeRow.content === "oauth" ? authTypeRow.id : undefined → authTypeRow.content !== "" ? authTypeRow.id : undefined
it('ZS4: Signing an agent out deletes its signed-in row and its auth-type row only when that reads "oauth": a token\'s auth-type row stays', () => {
  const row = (over: Partial<ServiceEnvRow>): ServiceEnvRow => ({
    id: "row-id",
    key: "SOME_KEY",
    content: "value",
    sensitive: false,
    ...over,
  });
  assert.deepStrictEqual(planClearSignedIn([], "claude-code"), {
    deleteOAuthId: undefined,
    deleteAuthTypeId: undefined,
  });
  assert.deepStrictEqual(
    planClearSignedIn([row({ id: "oauth-1", key: "ZCP_AGENT_OAUTH_CLAUDE_CODE" })], "claude-code"),
    { deleteOAuthId: "oauth-1", deleteAuthTypeId: undefined },
  );
  assert.deepStrictEqual(
    planClearSignedIn(
      [row({ id: "type-1", key: "ZCP_AGENT_AUTH_TYPE_CLAUDE_CODE", content: "oauth" })],
      "claude-code",
    ),
    { deleteOAuthId: undefined, deleteAuthTypeId: "type-1" },
  );
  assert.deepStrictEqual(
    planClearSignedIn(
      [row({ id: "type-1", key: "ZCP_AGENT_AUTH_TYPE_CLAUDE_CODE", content: "token" })],
      "claude-code",
    ),
    { deleteOAuthId: undefined, deleteAuthTypeId: undefined },
  );
  assert.deepStrictEqual(
    planClearSignedIn(
      [
        row({ id: "oauth-1", key: "ZCP_AGENT_OAUTH_CODEX" }),
        row({ id: "type-1", key: "ZCP_AGENT_AUTH_TYPE_CODEX", content: "oauth" }),
      ],
      "codex",
    ),
    { deleteOAuthId: "oauth-1", deleteAuthTypeId: "type-1" },
  );
});

// witness: apps/server/src/zerops/ZeropsAgentFlag.ts | body: { key: input.key, content: input.content, sensitive: false }, → body: { key: input.key, content: input.content, sensitive: true },
it.effect(
  "ZS5: The signed-in flag is written on the Mate's own service as a readable (non-sensitive) row reading true",
  () =>
    Effect.gen(function* () {
      const SERVICE_ID = "Nq49woUlTBeFYdP0jg4DQA";
      const MATE_KEY = "the-mates-own-zerops-key";
      const environment = resolveZeropsEnvironment({
        projectId: "TEST000000000000000023",
        apiHost: undefined,
        apiToken: MATE_KEY,
      })!;
      const json = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      const seen: Array<{ readonly method: string; readonly url: string; readonly body: unknown }> =
        [];
      const layer = Layer.mergeAll(
        Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make((request) =>
            Effect.sync(() => {
              let body: unknown;
              if (request.body._tag === "Uint8Array") {
                const text = request.body.text ?? new TextDecoder().decode(request.body.body);
                body = text.length > 0 ? decodeUnknownJson(text) : undefined;
              }
              seen.push({ method: request.method, url: request.url, body });
              const answer = request.url.includes("/process/")
                ? json({ status: "FINISHED" })
                : request.method === "GET"
                  ? json({ items: [] })
                  : json({ id: "process-1" });
              return HttpClientResponse.fromWeb(request, answer);
            }),
          ),
        ),
        Layer.succeed(
          ZeropsMateKeyModule.ZeropsMateKey,
          ZeropsMateKeyModule.snapshotOnlyReader(MATE_KEY),
        ),
      );
      yield* markSignedIn({
        environment,
        serviceId: SERVICE_ID,
        agentId: "claude-code",
        processes: Effect.succeed(Stream.never),
      }).pipe(Effect.provide(layer));
      assert.deepStrictEqual(
        seen.map((entry) => entry.method),
        ["GET", "POST", "GET"],
      );
      assert.deepStrictEqual(seen[1]?.body, {
        key: "ZCP_AGENT_OAUTH_CLAUDE_CODE",
        content: "true",
        sensitive: false,
      });
      assert.strictEqual(seen[1]?.url.endsWith(`/service-stack/${SERVICE_ID}/user-data`), true);
    }),
);

// witness: apps/server/src/zerops/zeropsApiWrite.ts | return yield* answered(input, httpClient.execute(request)); → return yield* answered(input, httpClient.execute(request)).pipe(Effect.retry({ times: 1 }));
it.effect(
  "ZS-WRITEONCE: A signed-in flag write Zerops does not answer is sent once, and the sign-in fails after 10 s saying the write may have been made; breaks: a lost write is sent again and Zerops runs a second registration process for one sign-in",
  () =>
    Effect.gen(function* () {
      const methods: Array<string> = [];
      const layer = Layer.mergeAll(
        Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make((request) =>
            Effect.suspend(() => {
              methods.push(request.method);
              return request.method === "GET"
                ? Effect.succeed(
                    HttpClientResponse.fromWeb(
                      request,
                      new Response(JSON.stringify({ items: [] }), {
                        status: 200,
                        headers: { "content-type": "application/json" },
                      }),
                    ),
                  )
                : Effect.never;
            }),
          ),
        ),
        Layer.succeed(
          ZeropsMateKeyModule.ZeropsMateKey,
          ZeropsMateKeyModule.snapshotOnlyReader("the-mates-own-zerops-key"),
        ),
      );
      const fiber = yield* markSignedIn({
        environment: resolveZeropsEnvironment({
          projectId: "TEST000000000000000023",
          apiHost: undefined,
          apiToken: "the-mates-own-zerops-key",
        })!,
        serviceId: "Nq49woUlTBeFYdP0jg4DQA",
        agentId: "claude-code",
        processes: Effect.succeed(Stream.never),
      }).pipe(Effect.provide(layer), Effect.flip, Effect.forkChild);
      yield* TestClock.adjust("10 seconds");
      yield* TestClock.adjust("1 minute");
      const exit = fiber.pollUnsafe();
      const reason = exit !== undefined && Exit.isSuccess(exit) ? exit.value.reason : "";
      assert.include(reason, "the ZCP_AGENT_OAUTH_CLAUDE_CODE write within 10 s");
      assert.include(reason, "It may have been made");
      assert.deepStrictEqual(methods, ["GET", "POST"]);
    }),
);

/** A Mate signing Claude Code in, no frame ever reaching it: `statuses` answer its process's reads in turn, the last from then on, `null` a 503. */
const signingInUnheard = (statuses: ReadonlyArray<string | null>) => {
  let reads = 0;
  const layer = Layer.mergeAll(
    Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make((request) =>
        Effect.sync(() => {
          const process = request.url.includes("/process/");
          const status = process ? statuses[Math.min(reads++, statuses.length - 1)] : undefined;
          const body = process
            ? { status }
            : request.method === "GET"
              ? { items: [] }
              : { id: "process-1" };
          return HttpClientResponse.fromWeb(
            request,
            new Response(JSON.stringify(body), {
              status: status === null ? 503 : 200,
              headers: { "content-type": "application/json" },
            }),
          );
        }),
      ),
    ),
    Layer.succeed(
      ZeropsMateKeyModule.ZeropsMateKey,
      ZeropsMateKeyModule.snapshotOnlyReader("the-mates-own-zerops-key"),
    ),
  );
  return markSignedIn({
    environment: resolveZeropsEnvironment({
      projectId: "TEST000000000000000023",
      apiHost: undefined,
      apiToken: "the-mates-own-zerops-key",
    })!,
    serviceId: "Nq49woUlTBeFYdP0jg4DQA",
    agentId: "claude-code",
    processes: Effect.succeed(Stream.never),
  }).pipe(Effect.provide(layer));
};

// witness: apps/server/src/zerops/ZeropsAgentFlag.ts | }).pipe(Effect.eventually); → });
it.effect(
  "ZS-ENDBYID: A sign-in's registration that Zerops ends without a frame reaching the Mate ends within seconds, asked by its process's id, and a read Zerops does not answer is asked again; breaks: a person signs in and the Mate goes on registering, or says it failed",
  () =>
    Effect.gen(function* () {
      // One read is two requests where the first is not answered.
      const fiber = yield* signingInUnheard([null, null, "RUNNING", null, null, "FINISHED"]).pipe(
        Effect.exit,
        Effect.forkChild,
      );
      // A second at a time: an answer's body is read between the clock's steps.
      for (let second = 0; second < 8; second++) yield* TestClock.adjust("1 second");
      const exit = fiber.pollUnsafe();
      assert.strictEqual(
        exit !== undefined && Exit.isSuccess(exit) && Exit.isSuccess(exit.value),
        true,
      );
    }),
);

// witness: apps/server/src/zerops/ZeropsAgentFlag.ts | const FOLLOW_BOUND = "1 hour"; → const FOLLOW_BOUND = "1 day";
it.effect(
  "ZS-ENDBOUND: A registration Zerops never ends is followed for an hour, then the sign-in fails; breaks: the Mate asks about it until it restarts and checks none of that agent's later sign-ins",
  () =>
    Effect.gen(function* () {
      const fiber = yield* signingInUnheard(["RUNNING"]).pipe(Effect.flip, Effect.forkChild);
      yield* TestClock.adjust("59 minutes");
      assert.strictEqual(fiber.pollUnsafe(), undefined);
      yield* TestClock.adjust("2 minutes");
      const exit = fiber.pollUnsafe();
      const reason = exit !== undefined && Exit.isSuccess(exit) ? exit.value.reason : "";
      assert.strictEqual(reason, "Zerops has not finished registering this sign-in in an hour.");
    }),
);

const TOKEN_AUTHORIZED_SNAPSHOT: ZeropsAgentAuthSnapshot = {
  available: true,
  agents: [
    {
      agentId: "claude-code",
      credPresent: true,
      flagOAuth: false,
      flagToken: true,
      providerAuth: "authenticated",
      state: "authorized-token",
    },
    {
      agentId: "codex",
      credPresent: false,
      flagOAuth: false,
      flagToken: false,
      providerAuth: "unknown",
      state: "not-authorized",
    },
  ],
};

const OAUTH_SNAPSHOT: ZeropsAgentAuthSnapshot = {
  available: true,
  agents: [
    {
      agentId: "claude-code",
      credPresent: true,
      flagOAuth: true,
      flagToken: false,
      providerAuth: "authenticated",
      state: "authorized",
    },
    {
      agentId: "codex",
      credPresent: false,
      flagOAuth: false,
      flagToken: false,
      providerAuth: "unknown",
      state: "not-authorized",
    },
  ],
};

const claudeSignedInBy = (subject: ZeropsUserId): ZeropsAgentAuthSnapshot => ({
  ...OAUTH_SNAPSHOT,
  agents: OAUTH_SNAPSHOT.agents.map((row) =>
    row.agentId === "claude-code" ? { ...row, authorizedBy: { subject } } : row,
  ),
});

/** An agent's sign-out over fakes that log each step as `[label, whose]`, in call order. */
const agentSignOutHarness = (input: {
  readonly login?: MateLogin;
  readonly snapshot?: ZeropsAgentAuthSnapshot;
  readonly cancelFails?: boolean;
  readonly stopSessionsFails?: boolean;
  readonly logoutSucceeds?: boolean;
  readonly credentialStillExists?: boolean | "unreadable";
  readonly clearSignedInFails?: boolean;
  readonly removalFails?: boolean;
  /** Who has signed Claude in by the time its sessions stopped. */
  readonly signedInMeanwhile?: ZeropsUserId;
}) =>
  Effect.gen(function* () {
    const log = yield* Ref.make<ReadonlyArray<readonly [string, string]>>([]);
    const record = (label: string, whose: string) =>
      Ref.update(log, (all) => [...all, [label, whose] as const]);
    const snapshot = yield* Ref.make(input.snapshot ?? OAUTH_SNAPSHOT);
    const options: ZeropsSignOutOptions = {
      isZeropsEnvironment: true,
      zeropsAgentAuth: {
        latest: Ref.get(snapshot),
        recheckNow: (agentId) => record("recheckNow", agentId),
        invalidatePendingMark: (agentId) => record("invalidatePendingMark", agentId),
      },
      zeropsAgentLogin: {
        cancel: (agentId) =>
          record("cancel", agentId).pipe(
            Effect.andThen(
              input.cancelFails
                ? Effect.fail({ _tag: "TerminalError", message: "boom" } as never)
                : Effect.void,
            ),
          ),
      },
      zeropsAgentFlag: {
        clearSignedIn: (agentId) =>
          record("clearSignedIn", agentId).pipe(
            Effect.andThen(
              input.clearSignedInFails
                ? Effect.fail(new ZeropsAgentFlagError({ reason: "down" }))
                : Effect.void,
            ),
          ),
      },
      zeropsLogins: {
        latest: Effect.succeed([]),
        resolve: (id) => Effect.succeed(input.login?.id === id ? input.login : undefined),
        recheckNow: () => Effect.void,
        standing: () => Effect.succeed(undefined),
        forget: (id) => record("forget", id),
      },
      stopSessions: (target) =>
        record("stopSessions", "agentId" in target ? target.agentId : target.loginId).pipe(
          Effect.andThen(
            input.stopSessionsFails ? Effect.die(new Error("stop dispatch failed")) : Effect.void,
          ),
          Effect.andThen(
            input.signedInMeanwhile === undefined
              ? Effect.void
              : Ref.set(snapshot, claudeSignedInBy(input.signedInMeanwhile)),
          ),
        ),
      runLogout: (login) =>
        record("runLogout", login.agent).pipe(Effect.as({ success: input.logoutSucceeds ?? true })),
      // An agent's own credential is named by its agent here, so a call names whose it was.
      agentCredentialPath: (agentId) => agentId,
      credentialExists: (path) =>
        record("credentialExists", path).pipe(
          Effect.andThen(
            input.credentialStillExists === "unreadable"
              ? PlatformError.systemError({
                  _tag: "PermissionDenied",
                  module: "FileSystem",
                  method: "exists",
                })
              : Effect.succeed(input.credentialStillExists ?? false),
          ),
        ),
      removeCredential: (path) =>
        record("removeCredential", path).pipe(
          Effect.andThen(
            input.removalFails
              ? PlatformError.systemError({
                  _tag: "PermissionDenied",
                  module: "FileSystem",
                  method: "remove",
                })
              : Effect.void,
          ),
        ),
    };
    const service = yield* make(options);
    const steps = Ref.get(log).pipe(Effect.map((all) => all.map(([label]) => label)));
    const called = (label: string) =>
      Ref.get(log).pipe(
        Effect.map((all) => all.filter(([step]) => step === label).map(([, whose]) => whose)),
      );
    return { service, steps, called };
  });

// witness: apps/server/src/zerops/ZeropsSignOut.ts | if (snapshot.agents.find((entry) => entry.agentId === agentId)?.flagToken) { → if (snapshot.agents.find((entry) => entry.agentId === agentId)?.flagOAuth) {
it.effect(
  "ZS6: An agent authorized by the project's token cannot be signed out, and the refusal cancels, stops, logs out and clears nothing",
  () =>
    Effect.gen(function* () {
      const { service, steps } = yield* agentSignOutHarness({
        snapshot: TOKEN_AUTHORIZED_SNAPSHOT,
      });
      const refused = yield* Effect.result(service.signOut({ agentId: "claude-code" }, BY_SERVER));
      assert.strictEqual(refusalReason(refused), "token-authorized");
      assert.deepStrictEqual(yield* steps, []);
    }),
);

// witness: apps/server/src/zerops/ZeropsSignOut.ts | signer !== undefined && !asker.ends(signer)) → signer === undefined && !asker.ends(signer!))
it.effect(
  "ZS-SIGNED-IN-ANEW: A login its new owner signed in while a hand-over stopped the former owner's sessions keeps its credential and its flag; breaks: the new owner's first sign-in is logged out right after it succeeds",
  () =>
    Effect.gen(function* () {
      const former = ZeropsUserId.make("u-former");
      const harness = yield* agentSignOutHarness({
        snapshot: claudeSignedInBy(former),
        signedInMeanwhile: ZeropsUserId.make("u-next"),
      });
      yield* harness.service.signOut(
        { agentId: "claude-code" },
        { ends: (person) => person === former },
      );
      assert.deepStrictEqual(yield* harness.steps, ["cancel", "stopSessions"]);
    }),
);

// witness: apps/server/src/zerops/ZeropsSignOut.ts | refusedTo("sign-out", target, asker).pipe( → refusedTo("sign-out", target, BY_SERVER).pipe(
it.effect(
  "ZS-SIGN-OUT-ASKER: an agent's login signed in by one member is signed out for that member or the server, while another member's sign-out is refused before it cancels, stops, logs out or clears anything; breaks: any member signs out the login another member signed in",
  () =>
    Effect.gen(function* () {
      const ada = ZeropsUserId.make("u-ada");
      const signedByAda = claudeSignedInBy(ada);
      const other = yield* agentSignOutHarness({ snapshot: signedByAda });
      const refused = yield* Effect.result(
        other.service.signOut(
          { agentId: "claude-code" },
          zeropsSubjectOf(ZeropsUserId.make("u-bob")),
        ),
      );
      assert.strictEqual(refusalReason(refused), "invalid-login");
      assert.deepStrictEqual(yield* other.steps, []);

      for (const asker of [zeropsSubjectOf(ada), BY_SERVER] as const) {
        const own = yield* agentSignOutHarness({ snapshot: signedByAda });
        yield* own.service.signOut({ agentId: "claude-code" }, asker);
        assert.deepStrictEqual(yield* own.called("recheckNow"), ["claude-code"]);
      }
    }),
);

// witness: apps/server/src/zerops/ZeropsSignOut.ts | const credentialLeft = left === undefined || left._tag === "Failure" || left.success; → const credentialLeft = left === undefined || left._tag === "Success" && left.success;
it.effect(
  "ZS-CREDUNREAD: A sign-out whose check for the credential file cannot be read removes the file all the same; breaks: an unreadable check leaves the agent's login on disk after the person signed out",
  () =>
    Effect.gen(function* () {
      const unread = yield* agentSignOutHarness({
        logoutSucceeds: true,
        credentialStillExists: "unreadable",
      });
      yield* unread.service.signOut({ agentId: "claude-code" }, BY_SERVER);
      assert.deepStrictEqual(yield* unread.called("removeCredential"), ["claude-code"]);
    }),
);

// witness: apps/server/src/zerops/ZeropsSignOut.ts | const credentialLeft = left === undefined || left._tag === "Failure" || left.success; → const credentialLeft = left !== undefined && (left._tag === "Failure" || left.success);
it.effect(
  "ZS7: An agent's sign-out cancels its login, stops its sessions, runs its CLI logout, removes the credential file when the logout failed or left it, then invalidates the pending mark, clears the flag and rechecks, in that order, and a failing step never stops the next",
  () =>
    Effect.gen(function* () {
      const ordered = yield* agentSignOutHarness({
        logoutSucceeds: true,
        credentialStillExists: true,
      });
      yield* ordered.service.signOut({ agentId: "claude-code" }, BY_SERVER);
      assert.deepStrictEqual(yield* ordered.steps, [
        "cancel",
        "stopSessions",
        "runLogout",
        "credentialExists",
        "removeCredential",
        "invalidatePendingMark",
        "clearSignedIn",
        "recheckNow",
      ]);
      assert.deepStrictEqual(yield* ordered.called("removeCredential"), ["claude-code"]);

      const gone = yield* agentSignOutHarness({
        logoutSucceeds: true,
        credentialStillExists: false,
      });
      yield* gone.service.signOut({ agentId: "claude-code" }, BY_SERVER);
      assert.deepStrictEqual(yield* gone.called("credentialExists"), ["claude-code"]);
      assert.deepStrictEqual(yield* gone.called("removeCredential"), []);

      const failedLogout = yield* agentSignOutHarness({ logoutSucceeds: false });
      yield* failedLogout.service.signOut({ agentId: "claude-code" }, BY_SERVER);
      assert.deepStrictEqual(yield* failedLogout.called("credentialExists"), []);
      assert.deepStrictEqual(yield* failedLogout.called("removeCredential"), ["claude-code"]);

      for (const [failing, reached] of [
        [{ cancelFails: true }, ["cancel", "stopSessions", "clearSignedIn", "recheckNow"]],
        [{ stopSessionsFails: true }, ["stopSessions", "runLogout", "clearSignedIn", "recheckNow"]],
        [{ clearSignedInFails: true }, ["clearSignedIn", "recheckNow"]],
      ] as const) {
        const harness = yield* agentSignOutHarness(failing);
        yield* harness.service.signOut({ agentId: "claude-code" }, BY_SERVER);
        for (const step of reached) {
          assert.deepStrictEqual(yield* harness.called(step), ["claude-code"]);
        }
      }
    }),
);

// witness: apps/server/src/zerops/ZeropsSignOut.ts | stays ? Effect.fail(cause) : Effect.void → Effect.void
it.effect(
  "ZS-LEAVES: A sign-out says what it left: sessions that would not stop, and a credential that is still there or cannot be read after a failed removal; a failed logout or flag is said and leaves nothing usable, and with nothing left it says so",
  () =>
    Effect.gen(function* () {
      for (const [failing, left, gone] of [
        [{}, [], true],
        [{ stopSessionsFails: true }, ["sessions"], false],
        [{ credentialStillExists: true, removalFails: true }, ["credential"], false],
        [{ credentialStillExists: "unreadable", removalFails: true }, ["credential"], false],
        [{ cancelFails: true }, ["sign-in-running"], false],
        [{ logoutSucceeds: false, removalFails: true }, ["logout"], true],
        [{ clearSignedInFails: true }, ["flag"], true],
      ] as const) {
        const { service } = yield* agentSignOutHarness(failing);
        const end = yield* service.signOut({ agentId: "claude-code" }, BY_SERVER);
        assert.deepStrictEqual(end, { anew: false, left: [...left] });
        assert.strictEqual(goneFor(end), gone);
      }
    }),
);

const encodeLoginError = Schema.encodeSync(ZeropsAgentLoginError);

// witness: apps/server/src/zerops/registerZeropsRpc.ts |           ZeropsSignOutModule.signOutAnswer, →           () => Effect.void,
it.effect(
  "ZS-STAYS: Sign-out returns no value on success and tells the person what still works if a step fails. A failed logout or flag alone leaves nothing usable. Breaks: the menu says signed out while the login still works",
  () =>
    Effect.gen(function* () {
      const signer = ZeropsUserId.make("user-1");
      for (const [failing, said] of [
        [{}, undefined],
        [{ logoutSucceeds: false }, undefined],
        [{ clearSignedInFails: true }, undefined],
        [{ logoutSucceeds: false, clearSignedInFails: true }, undefined],
        [{ cancelFails: true }, "a sign-in is still running"],
        [{ stopSessionsFails: true }, "a session on it may still be running"],
        [
          { credentialStillExists: true, removalFails: true },
          "its credential is still on this Mate",
        ],
        [
          { stopSessionsFails: true, credentialStillExists: true, removalFails: true },
          "a session on it may still be running and its credential is still on this Mate",
        ],
        [
          {
            cancelFails: true,
            stopSessionsFails: true,
            credentialStillExists: true,
            removalFails: true,
            clearSignedInFails: true,
          },
          "a sign-in is still running, a session on it may still be running and its credential is still on this Mate",
        ],
      ] as const) {
        const { service } = yield* agentSignOutHarness({
          ...failing,
          snapshot: claudeSignedInBy(signer),
        });
        const pressed = registerZeropsRpc({
          zeropsSignOut: service,
          subject: zeropsSubjectOf(signer),
          admit: (_method, effect) => effect,
        } as RegisterZeropsRpcDeps)[WS_METHODS.zeropsAgentLoginSignOut];
        const answer = yield* Effect.result(
          pressed({ agentId: "claude-code" }, undefined as never) as Effect.Effect<
            void,
            ZeropsAgentLoginError
          >,
        );
        const expected: Result.Result<void, typeof ZeropsAgentLoginError.Encoded> =
          said === undefined
            ? Result.succeed(undefined)
            : Result.fail({ _tag: "ZeropsAgentLoginError", reason: "unavailable", detail: said });
        assert.deepStrictEqual(Result.mapError(answer, encodeLoginError), expected);
      }
    }),
);

// witness: apps/server/src/zerops/ZeropsSignOut.ts | if (!goneFor(end)) { → if (end.anew) {
it.effect(
  "ZS-REMOVE: Removing an additional login keeps its row and reports what remains if sign-out leaves it usable",
  () =>
    Effect.gen(function* () {
      const login: MateLogin = {
        id: "codex-work",
        agent: "codex",
        kind: "subscription",
        label: "work",
        home: "/home/logins/codex-work",
        keyStored: false,
      };
      const { service, called } = yield* agentSignOutHarness({
        login,
        stopSessionsFails: true,
        credentialStillExists: true,
        removalFails: true,
      });
      const result = yield* Effect.result(
        service.remove(login.id, SessionSubject.make("test-person")),
      );
      assert.deepStrictEqual(yield* called("forget"), []);
      const detail = Result.isFailure(result) ? result.failure.detail : "";
      assert.strictEqual(
        detail,
        "a session on it may still be running and its credential is still on this Mate",
      );
    }),
);

// witness: apps/server/src/engine/live.ts | failed = cause; → failed = undefined;
it.effect(
  "ZS-CLOSED: The engine says when it could not close a session, and asked for those opened before a time leaves a later one; breaks: a sign-out says a former owner's work ended while it runs on, or later ends somebody else's",
  () =>
    Effect.gen(function* () {
      const codex = ProviderInstanceId.make("codex");
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      const engine = yield* world.engine;
      yield* engine.assignAgent(mate, {
        instanceId: codex,
        driver: "codex",
        model: "test-model",
        profile: { kind: "mate" },
      });
      yield* world.tell({ _tag: "Send", text: "Go." });
      yield* world.within(
        Effect.flatMap(
          SqlClient.SqlClient,
          (sql) => sql`CREATE TRIGGER no_sign_out BEFORE INSERT ON engine_receipt
            WHEN NEW.command_id LIKE 'sign-out:%' BEGIN SELECT RAISE(ABORT, 'full'); END`,
        ),
      );
      const failed = yield* Effect.result(engine.stopSessionsOn([codex], "sign-out"));
      assert.isTrue(Result.isFailure(failed));
      yield* world.within(
        Effect.flatMap(SqlClient.SqlClient, (sql) => sql`DROP TRIGGER no_sign_out`),
      );
      const open = () =>
        Effect.map(world.sessionsOpen, (all) => all.filter(({ state }) => state === "open").length);
      yield* engine.stopSessionsOn([codex], "sign-out", "1970-01-01T00:00:00.000Z");
      yield* world.settle;
      assert.strictEqual(yield* open(), 1);
      yield* engine.stopSessionsOn([codex], "sign-out", "9999-01-01T00:00:00.000Z");
      yield* world.settle;
      assert.strictEqual(yield* open(), 0);
    }),
);

// witness: apps/server/src/engine/live.ts | session.instanceId ?? agent?.instanceId → agent?.instanceId ?? session.instanceId
it.effect(
  "ZS-REASSIGNED: After a conversation switches agents, only signing out the original agent closes its open session",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      const engine = yield* world.engine;
      const original = ProviderInstanceId.make("codex");
      const next = ProviderInstanceId.make("codex-other");
      const agent = {
        driver: "codex",
        model: "test-model",
        profile: { kind: "mate" },
      } as const;
      yield* engine.assignAgent(mate, { ...agent, instanceId: original });
      yield* world.tell({ _tag: "Send", text: "Go." });
      yield* world.agent((provider, thread) => provider.finish(thread));
      assert.isTrue(yield* engine.assignAgent(mate, { ...agent, instanceId: next }));
      for (const [target, expected] of [
        [next, "open"],
        [original, "closed"],
      ] as const) {
        yield* engine.stopSessionsOn([target], "sign-out", "9999-01-01T00:00:00.000Z");
        yield* world.settle;
        assert.deepStrictEqual(
          (yield* world.sessionsOpen).map(({ state }) => state),
          [expected],
        );
      }
    }),
);

// witness: apps/server/src/zerops/ZeropsSignOut.ts | return sessionsBefore === undefined → return true
it.effect(
  "ZS-SESSIONS-LEFT: Asked only for the sessions an earlier sign-out left, it stops those and touches no credential, also of a key forgotten since; breaks: the new owner's credential goes with the former owner's session",
  () =>
    Effect.gen(function* () {
      for (const target of [
        { agentId: "claude-code" },
        { loginId: "claudeAgent-forgotten" },
      ] as const) {
        const { service, steps } = yield* agentSignOutHarness({});
        const end = yield* Effect.option(
          service.signOut(target, { ends: () => true, sessionsBefore: "1970-01-01T00:00:00.000Z" }),
        );
        assert.deepStrictEqual(end, Option.some({ anew: false, left: [] }));
        assert.deepStrictEqual(yield* steps, ["stopSessions"]);
      }
    }),
);

// witness: apps/server/src/zerops/ZeropsSignOut.ts |       if (DEFAULT_LOGIN_IDS.has(loginId)) { →       if (DEFAULT_LOGIN_IDS.has(loginId.toLowerCase())) {
it.effect(
  "ZS8: An API-key login is removed without a CLI and never signed out for a person, offboarding forgets it once its sessions stopped, an agent's own login cannot be removed, and an unknown login is refused",
  () =>
    Effect.gen(function* () {
      const WORK: MateLogin = {
        id: "claudeAgent-work",
        agent: "claude-code",
        kind: "subscription",
        label: "work",
        home: "/home/zerops/.mate/logins/claudeAgent-work",
        keyStored: false,
      };
      const KEY: MateLogin = {
        id: "claudeAgent-api-key",
        agent: "claude-code",
        kind: "apiKey",
        label: "",
        home: "/home/zerops/.mate/logins/claudeAgent-api-key",
        keyStored: true,
      };
      const order = yield* Ref.make<ReadonlyArray<string>>([]);
      const step = (label: string) => Ref.update(order, (all) => [...all, label]);
      const service = yield* make({
        isZeropsEnvironment: true,
        zeropsAgentAuth: {
          latest: Effect.succeed(OAUTH_SNAPSHOT),
          recheckNow: () => Effect.void,
          invalidatePendingMark: () => Effect.void,
        },
        zeropsAgentFlag: { clearSignedIn: () => Effect.void },
        agentCredentialPath: (agentId) => agentId,
        stopSessions: () => step("stop"),
        zeropsLogins: {
          latest: Effect.succeed([]),
          resolve: (id) => Effect.succeed([WORK, KEY].find((login) => login.id === id)),
          recheckNow: (id) => step(`recheck:${id}`),
          standing: () => Effect.succeed(undefined),
          forget: (id) => step(`forget:${id}`),
        },
        zeropsAgentLogin: {
          cancel: (agentId, _asker, loginId) => step(`cancel:${agentId}:${loginId}`),
        },
        runLogout: (login) => step(`logout:${login.home}`).pipe(Effect.as({ success: true })),
        credentialExists: (path) => step(`exists:${path}`).pipe(Effect.as(false)),
        removeCredential: (path) => step(`remove:${path}`),
      });

      const keySignOut = yield* Effect.result(service.signOut({ loginId: KEY.id }, BY_SERVER));
      assert.strictEqual(refusalReason(keySignOut), "invalid-login");
      assert.deepStrictEqual(yield* Ref.get(order), []);

      yield* service.remove(KEY.id, SessionSubject.make("test-person"));
      assert.deepStrictEqual(yield* Ref.get(order), ["stop", `forget:${KEY.id}`]);

      yield* Ref.set(order, []);
      yield* service.signOut({ loginId: KEY.id }, { ends: () => true });
      assert.deepStrictEqual(yield* Ref.get(order), ["stop", `forget:${KEY.id}`]);

      const unknown = yield* Effect.result(service.signOut({ loginId: "codex-gone" }, BY_SERVER));
      assert.strictEqual(refusalReason(unknown), "unknown-login");
      const own = yield* Effect.result(
        service.remove("claudeAgent", SessionSubject.make("test-person")),
      );
      assert.strictEqual(refusalReason(own), "default-login");
    }),
);

// witness: apps/server/src/zerops/ZeropsSignOut.ts | ? [...new Set([defaultInstanceIdForAgent(target.agentId), target.agentId])] → ? [defaultInstanceIdForAgent(target.agentId), target.agentId]
it.effect(
  "ZS9: A sign-out stops the sessions on each instance id the login is known by: an agent's default instance and its agent id, once when they are the same, and a further login's own id",
  () =>
    Effect.gen(function* () {
      for (const [target, expected] of [
        [{ agentId: "claude-code" }, ["claudeAgent", "claude-code"]],
        [{ agentId: "codex" }, ["codex"]],
        [{ loginId: "claudeAgent-work" }, ["claudeAgent-work"]],
      ] as const satisfies ReadonlyArray<readonly [SignOutTarget, ReadonlyArray<string>]>) {
        const calls: Array<{ instanceIds: ReadonlyArray<string>; cause: string }> = [];
        yield* stopSessionsOnEngine({
          stopSessionsOn: (instanceIds, cause) =>
            Effect.sync(() => void calls.push({ instanceIds, cause })),
        })(target);
        assert.deepStrictEqual(calls, [{ instanceIds: expected, cause: "sign-out" }]);
      }
    }),
);

// witness: apps/server/src/zerops/zeropsAgentProviderOverlay.ts | if (agent === undefined || !provider.enabled || !provider.installed) return provider; → if (agent === undefined || !provider.enabled) return provider;
it("ZS10: On Zerops the project's sign-in flag decides whether Claude Code or Codex can be picked: a signed-in agent is ready, keeping the driver's account details and a working agent's note, any other state cannot be picked and says why, and other drivers, an uninstalled driver and anything outside Zerops are left as the driver reports them", () => {
  const CODEX = ProviderDriverKind.make("codex");
  const CLAUDE = ProviderDriverKind.make("claudeAgent");
  const OPENCODE = ProviderDriverKind.make("opencode");
  const provider = (
    driver: ProviderDriverKind,
    overrides?: Partial<ServerProvider>,
  ): ServerProvider => ({
    instanceId: defaultInstanceIdForDriver(driver),
    driver,
    enabled: true,
    installed: true,
    version: "1.0.0",
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-09-22T18:00:00.000Z",
    models: [],
    slashCommands: [],
    skills: [],
    ...overrides,
  });
  // What the Codex driver reported for minutes after the sign-in, while the project's flag already said signed in.
  const STALE_CODEX = provider(CODEX, {
    status: "error",
    auth: { status: "unauthenticated" },
    message: "Codex CLI is not authenticated. Run `codex login` and try again.",
  });
  const agent = (
    agentId: ZeropsAgentAuth["agentId"],
    state: ZeropsAgentAuth["state"],
    providerAuth: ZeropsAgentAuth["providerAuth"] = "unknown",
  ): ZeropsAgentAuth => ({
    agentId,
    credPresent: state !== "not-authorized" && state !== "reconnect",
    flagOAuth: state === "authorized" || state === "reconnect",
    flagToken: state === "authorized-token",
    providerAuth,
    state,
  });
  const snapshot = (...agents: ReadonlyArray<ZeropsAgentAuth>): ZeropsAgentAuthSnapshot => ({
    available: true,
    agents,
  });
  const codexOf = (providers: ReadonlyArray<ServerProvider>) =>
    providers.find((entry) => entry.driver === CODEX);

  const signedIn = codexOf(
    overlayZeropsAgentAuth([STALE_CODEX], snapshot(agent("codex", "authorized"))),
  );
  expect(signedIn?.status).toBe("ready");
  expect(signedIn?.auth.status).toBe("authenticated");
  expect(signedIn?.message).toBeUndefined();

  const withAccount = codexOf(
    overlayZeropsAgentAuth(
      [
        provider(CODEX, {
          auth: { status: "authenticated", email: "dev@example.com" },
          message: "A newer Codex is available.",
        }),
      ],
      snapshot(agent("codex", "authorized")),
    ),
  );
  expect(withAccount?.auth).toEqual({ status: "authenticated", email: "dev@example.com" });
  expect(withAccount?.message).toBe("A newer Codex is available.");

  for (const [state, providerAuth, status] of [
    ["not-authorized", "unknown", "error"],
    ["reconnect", "unknown", "error"],
    ["authorized", "unauthenticated", "error"],
    ["local-only", "authenticated", "warning"],
  ] as const) {
    const codex = codexOf(
      overlayZeropsAgentAuth([provider(CODEX)], snapshot(agent("codex", state, providerAuth))),
    );
    expect(codex?.status).toBe(status);
    expect(codex?.message).toBeTypeOf("string");
  }

  const notInstalled = provider(CLAUDE, {
    installed: false,
    status: "error",
    message: "not found",
  });
  const opencode = provider(OPENCODE, { status: "warning" });
  expect(
    overlayZeropsAgentAuth(
      [notInstalled, opencode],
      snapshot(agent("claude-code", "authorized"), agent("codex", "authorized")),
    ),
  ).toEqual([notInstalled, opencode]);

  const outside = [STALE_CODEX];
  expect(overlayZeropsAgentAuth(outside, { available: false, agents: [] })).toBe(outside);
});

// witness: apps/server/src/zerops/zeropsTurnAuthFailure.ts | event.payload.message.trimStart().startsWith(opening), → event.payload.message.includes("could not authenticate") || event.payload.message.trimStart().startsWith(opening),
it("ZS11: A turn counts as failed for want of a login only when its error is Claude's own signed-out opening or Codex's unauthorized or 401 answer, and it names the instance the turn ran on, a further login's too; a warning, another failure, a Git refusal or another driver's error does not", () => {
  const CLAUDE_SIGNED_OUT =
    "Claude could not authenticate. For subscription login, run `claude auth login` on this environment's machine, then start a new thread. For API-key authentication, check this instance's configured credentials.";
  const event = (input: {
    readonly type: string;
    readonly provider: string;
    readonly providerInstanceId?: string;
    readonly payload: unknown;
  }): SpiEvent =>
    ({
      eventId: "evt-1",
      threadId: "thread-1",
      createdAt: "2026-09-23T12:00:00Z",
      ...input,
    }) as SpiEvent;
  const codexError = (codexErrorInfo: unknown) => ({
    message: "codex failed",
    class: "provider_error",
    detail: { error: { message: "codex failed", codexErrorInfo }, willRetry: false },
  });

  for (const [input, expected] of [
    [
      event({
        type: "runtime.error",
        provider: "claudeAgent",
        payload: { message: CLAUDE_SIGNED_OUT },
      }),
      { agentId: "claude-code", instanceId: "claudeAgent" },
    ],
    [
      event({
        type: "runtime.error",
        provider: "claudeAgent",
        payload: {
          message:
            "Claude's sign-in has expired. Sign Claude in again, then send a message to pick up where it left off.",
        },
      }),
      { agentId: "claude-code", instanceId: "claudeAgent" },
    ],
    [
      event({ type: "runtime.error", provider: "codex", payload: codexError("unauthorized") }),
      { agentId: "codex", instanceId: "codex" },
    ],
    [
      event({
        type: "runtime.error",
        provider: "codex",
        payload: codexError({ responseStreamConnectionFailed: { httpStatusCode: 401 } }),
      }),
      { agentId: "codex", instanceId: "codex" },
    ],
    [
      event({
        type: "runtime.error",
        provider: "claudeAgent",
        providerInstanceId: "claude-code",
        payload: { message: CLAUDE_SIGNED_OUT },
      }),
      { agentId: "claude-code", instanceId: "claude-code" },
    ],
    [
      event({
        type: "runtime.error",
        provider: "codex",
        payload: codexError("usageLimitExceeded"),
      }),
      undefined,
    ],
    [
      event({
        type: "runtime.error",
        provider: "codex",
        payload: codexError({ httpConnectionFailed: { httpStatusCode: 503 } }),
      }),
      undefined,
    ],
    [
      event({
        type: "runtime.error",
        provider: "claudeAgent",
        payload: { message: "Claude API is overloaded (529). Try again shortly." },
      }),
      undefined,
    ],
    [
      event({
        type: "runtime.error",
        provider: "claudeAgent",
        payload: { message: "mirror_error: Git could not authenticate with the remote." },
      }),
      undefined,
    ],
    [
      event({
        type: "runtime.warning",
        provider: "claudeAgent",
        payload: { message: CLAUDE_SIGNED_OUT },
      }),
      undefined,
    ],
    [
      event({ type: "runtime.error", provider: "cursor", payload: { message: CLAUDE_SIGNED_OUT } }),
      undefined,
    ],
    [
      event({
        type: "runtime.error",
        provider: "claudeAgent",
        providerInstanceId: "claude-work",
        payload: { message: CLAUDE_SIGNED_OUT },
      }),
      { agentId: "claude-code", instanceId: "claude-work" },
    ],
  ] as const) {
    expect(turnAuthFailure(input)).toEqual(expected);
  }
});

// witness: apps/server/src/zerops/ZeropsAgentAuthVerify.ts | without: GOOGLE_BILLING_VARIABLES, → without: [],
it.effect(
  "ZS12: An Antigravity login check runs `agy models` without the project's Gemini and Google Cloud keys (`GEMINI_API_KEY`, `GOOGLE_API_KEY`, `GOOGLE_CLOUD_PROJECT`), so a project's key never signs the agent in on its bill, and its \"Please sign in\" answer reads signed out",
  () =>
    Effect.gen(function* () {
      const calls: Array<{
        command: string;
        args: ReadonlyArray<string>;
        without: ReadonlyArray<string> | undefined;
      }> = [];
      const spawn: AgentAuthProbeSpawn = (command, args, _timeout, without) => {
        calls.push({ command, args, without });
        return Effect.succeed({
          stdout: "Error: Please sign in to view available models.",
          stderr: "",
          code: 1,
        });
      };
      const result = yield* verifyAgentAuth("antigravity", {
        spawn,
        codexAccount: Effect.die("an Antigravity check asked Codex"),
        grokSignIn: Effect.die("an Antigravity check asked Grok Build"),
      });
      expect(result.status).toBe("unauthenticated");
      expect(calls.map(({ command, args }) => ({ command, args }))).toEqual([
        { command: "agy", args: ["models"] },
      ]);
      expect(calls[0]?.without).toEqual(
        expect.arrayContaining(["GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_CLOUD_PROJECT"]),
      );
    }),
);

// witness: apps/server/src/zerops/zeropsAgentLoginHandlers.ts | authUrlPattern: /https:\/\/cursor\.com\/api\/auth\/login/, → authUrlPattern: /https:\/\/cursor\.com\/loginDeepControl/,
it("ZS-GROK-LINK: Grok Build's sign-in link is read whole from its recorded `grok login --device-auth` output (2.0.15), with no code to confirm beside it; breaks: the person waits for a link that never comes", () => {
  const handler = ZEROPS_AGENT_LOGIN_HANDLERS.grok;
  const output = parseTerminalOutput(grokBuildLogin.loginDeviceAuthOutput);
  expect(matchAuthUrl(output, handler.authUrlPattern)).toEqual({
    status: "complete",
    value:
      "https://cursor.com/api/auth/login?redirect_uri=%2FloginDeepControl%3Fchallenge%3DAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA%26uuid%3D00000000-0000-4000-8000-000000000000%26mode%3Dlogin%26redirectTarget%3Dcli%26surface%3Dgrok-build%26signInStarted%3D1&force_authkit=1",
  });
  expect(handler.deviceCodePattern).toBeUndefined();
});

// witness: apps/server/src/zerops/zeropsAgentLoginHandlers.ts | pressEnterWhenStalled: true, // takes the method menu's Cursor → pressEnterWhenStalled: false, // takes the method menu's Cursor
it("ZS-GROK-MENU: In a Mate's terminal Grok Build's sign-in first asks for a sign-in method, Cursor chosen, and the sign-in answers it with Enter once the menu stands still; breaks: the sign-in sits on \"Starting Grok Build's sign-in\" and its link never comes", () => {
  const step = stepLoginOutput({
    phase: "starting",
    handler: ZEROPS_AGENT_LOGIN_HANDLERS.grok,
    buffer: grokBuildLogin.methodMenuOutput,
  });
  expect(step).toMatchObject({ nextPhase: "starting", armStall: true });
  expect(stallLoginAction("starting").write).toBe("\r");
});
