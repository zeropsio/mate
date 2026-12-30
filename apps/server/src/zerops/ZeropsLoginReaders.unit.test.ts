import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import {
  ProviderDriverKind,
  type ProviderInstanceConfig,
  ZeropsUserId,
  zeropsSubjectOf,
} from "@t3tools/contracts";
import { turnRefusal } from "@t3tools/shared/zeropsAgentAuth";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Fiber from "effect/Fiber";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as PlatformError from "effect/PlatformError";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import { instanceProcessEnvironment } from "../spi/agentProjectToken.ts";
import * as ZeropsAgentAuth from "./ZeropsAgentAuth.ts";
import { ZeropsAgentFlagError } from "./ZeropsAgentFlag.ts";
import { holdTokens, leaveOutHeldTokens, tokensAreHeld } from "./heldTokens.ts";
import * as ZeropsLogins from "./ZeropsLogins.ts";
import { memorySignInStore } from "./zeropsSignIns.ts";
import { extraLoginAgent, makeExtraLoginId } from "./zeropsLoginIds.ts";

// witness: apps/server/src/zerops/ZeropsAgentAuthVerify.ts | status: "unknown", checkedAt, reason → status: "unauthenticated", checkedAt, reason
it.effect(
  "RH7: A failed login check reports an inconclusive answer and other checks still finish",
  () => {
    const home = "/mate";
    const broken = "claudeAgent-broken";
    const unreadable = "claudeAgent-unreadable";
    const working = "claudeAgent-working";
    const instances = Object.fromEntries(
      [broken, unreadable, working].map((id) => [
        id,
        {
          driver: ProviderDriverKind.make("claudeAgent"),
          config: { homePath: `${home}/.mate/logins/${id}` },
        },
      ]),
    );
    const watch = () => ({ dispose: () => {} });
    let defaultCheckFailed = true;
    const fileSystem = FileSystem.makeNoop({
      exists: (file) =>
        file.includes(`/${unreadable}/`)
          ? Effect.fail(
              PlatformError.systemError({
                _tag: "PermissionDenied",
                module: "FileSystem",
                method: "exists",
              }),
            )
          : Effect.succeed(file.endsWith("/.credentials.json")),
      readFileString: () => Effect.succeed('{"ZCP_AGENT_OAUTH_CLAUDE_CODE":"true"}'),
    });

    return Effect.gen(function* () {
      const defaults = yield* ZeropsAgentAuth.make({
        agentFlag: { markSignedIn: () => Effect.die("Unexpected platform flag write") },
        refreshProviderAuth: () =>
          defaultCheckFailed
            ? Effect.die("CLI defect")
            : Effect.succeed({ status: "unauthenticated", checkedAt: 2_000 }),
        homeDir: home,
        envStorePath: "/env-store",
        environmentOf: () => Effect.succeed({}),
        isZeropsEnvironment: true,
        watch,
      });
      const extras = yield* ZeropsLogins.make({
        isZeropsEnvironment: true,
        homeDir: home,
        readInstances: Effect.succeed(instances),
        instanceChanges: Stream.empty,
        editInstances: () => Effect.die("Unexpected settings edit"),
        verify: ({ id }) =>
          id === broken
            ? Effect.die("CLI defect")
            : Effect.succeed({ status: "authenticated", checkedAt: 1_000 }),
        watch,
      });

      yield* TestClock.adjust("1 second");
      expect(yield* extras.latest).toMatchObject([
        { id: broken, verification: { status: "unknown", reason: expect.any(String) } },
        { id: unreadable, verification: { status: "unknown", reason: expect.any(String) } },
        { id: working, state: "authorized", verification: { status: "authenticated" } },
      ]);
      const claude = defaults.latest.pipe(
        Effect.map(({ agents }) => agents.find(({ agentId }) => agentId === "claude-code")),
      );
      expect(yield* claude).toMatchObject({
        verification: { status: "unknown", reason: expect.any(String) },
      });
      defaultCheckFailed = false;
      yield* defaults.recheckNow("claude-code");
      yield* TestClock.adjust("1 second");
      expect(yield* claude).toMatchObject({ verification: { status: "unauthenticated" } });
    }).pipe(
      Effect.scoped,
      Effect.provide(Path.layer),
      Effect.provideService(FileSystem.FileSystem, fileSystem),
    );
  },
);

// witness: apps/server/src/zerops/zeropsLoginIds.ts | id = `${base}-${NodeCrypto.randomUUID()}`; → id = base;
it("RH-LOGINREPLACEMENT: Reusing a label gives the replacement login its own id and home so an old removal cannot reach it", () => {
  for (const input of [
    { agent: "codex", kind: "subscription", label: "work" },
    { agent: "claude-code", kind: "subscription", label: "a long subscription label" },
    { agent: "claude-code", kind: "apiKey", label: "" },
  ] as const) {
    const removed = makeExtraLoginId(input, new Set());
    const replacement = makeExtraLoginId(input, new Set());
    expect(replacement).not.toBe(removed);
    expect(extraLoginAgent(replacement)).toBe(input.agent);
  }
});

// witness: apps/server/src/zerops/ZeropsLogins.ts | if (listed) yield* requestCheck(id); → if (!listed) yield* requestCheck(id);
it.effect(
  "RH-FURTHEREXPIRED: A turn of a second login that failed signed out has that login checked at once, and an instance no login lists is asked nothing; breaks: the login goes on reading signed in until its next periodic check, and the next message fails too",
  () => {
    const work = "claudeAgent-work";
    const asked: Array<string> = [];
    let expired = false;
    return Effect.gen(function* () {
      const failures = yield* Queue.unbounded<string>();
      const extras = yield* ZeropsLogins.make({
        isZeropsEnvironment: true,
        homeDir: "/mate",
        readInstances: Effect.succeed({
          [work]: {
            driver: ProviderDriverKind.make("claudeAgent"),
            config: { homePath: `/mate/.mate/logins/${work}` },
          },
        }),
        instanceChanges: Stream.empty,
        editInstances: () => Effect.die("Unexpected settings edit"),
        verify: ({ id }) =>
          Effect.sync(() => {
            asked.push(id);
            return { status: expired ? "unauthenticated" : "authenticated", checkedAt: 1_000 };
          }),
        turnAuthFailures: Stream.fromQueue(failures),
        watch: () => ({ dispose: () => {} }),
      });
      yield* TestClock.adjust("1 second");
      expect(yield* extras.latest).toMatchObject([{ id: work, state: "authorized" }]);

      expired = true;
      yield* Queue.offer(failures, "claudeAgent");
      yield* TestClock.adjust("1 second");
      expect(asked).toEqual([work]);
      yield* Queue.offer(failures, work);
      yield* TestClock.adjust("1 second");
      expect(asked).toEqual([work, work]);
      expect(yield* extras.latest).toMatchObject([{ id: work, state: "needs-reauth" }]);
    }).pipe(
      Effect.scoped,
      Effect.provide(Path.layer),
      Effect.provideService(
        FileSystem.FileSystem,
        FileSystem.makeNoop({ exists: () => Effect.succeed(true) }),
      ),
    );
  },
);

// witness: apps/server/src/zerops/ZeropsLogins.ts | if (signedAt[id] !== undefined || ( → if (signedAt[id] === undefined || (
it.effect(
  "RH-ADDED-CANCELLED: An account added for a sign-in its person cancelled goes from the Mate, also when one like it was removed before, and one that was ever signed in or holds a credential stays; breaks: every cancelled Add an account leaves an empty account in the model selector, or cancelling a second sign-in deletes the account a crewmate runs on",
  () => {
    const claude = (id: string): ProviderInstanceConfig => ({
      driver: ProviderDriverKind.make("claudeAgent"),
      config: { homePath: `/mate/.mate/logins/${id}` },
    });
    const [added, signedOut, held] = [
      "claudeAgent-account",
      "claudeAgent-signed-out",
      "claudeAgent-held",
    ] as const;
    let instances: Readonly<Record<string, ProviderInstanceConfig>> = {
      [added]: claude(added),
      [signedOut]: claude(signedOut),
      [held]: claude(held),
    };
    return Effect.gen(function* () {
      const signIns = yield* memorySignInStore();
      const by = ZeropsUserId.make("u-ada");
      yield* signIns.save(signedOut, { by });
      yield* signIns.clear(signedOut);
      const logins = yield* ZeropsLogins.make({
        isZeropsEnvironment: true,
        homeDir: "/mate",
        readInstances: Effect.sync(() => instances),
        instanceChanges: Stream.empty,
        editInstances: (decide) =>
          Effect.map(decide(instances), ([edit, answer]) => {
            const { [edit?.instanceId ?? ""]: _edited, ...others } = instances;
            instances =
              edit?.kind === "add" ? { ...others, [edit.instanceId]: edit.instance } : others;
            return [instances, answer] as const;
          }),
        verify: () => Effect.succeed({ status: "authenticated", checkedAt: 1_000 }),
        signIns,
        watch: () => ({ dispose: () => {} }),
      });
      const cancelled = Effect.flatMap(logins.latest, (rows) =>
        Effect.forEach(rows, ({ id }) => logins.forgetUnused(id)),
      );
      const left = Effect.map(logins.latest, (rows) => rows.map(({ id }) => id));
      yield* cancelled;
      expect(yield* left).toEqual([signedOut, held]);

      const add = logins.add(
        { agent: "claude-code", kind: "subscription", label: "" },
        zeropsSubjectOf(by),
      );
      const again = yield* add;
      if (!("id" in again)) return expect.fail("the account was not added");
      expect(again.id).toMatch(/^claudeAgent-account-./);
      yield* signIns.save(again.id, { by });
      yield* signIns.clear(again.id);
      yield* cancelled;
      expect(yield* left).toEqual([signedOut, held, again.id]);
      yield* logins.forget(again.id);
      expect(yield* add).not.toEqual(again);
      yield* cancelled;
      expect(yield* left).toEqual([signedOut, held]);
    }).pipe(
      Effect.scoped,
      Effect.provide(Path.layer),
      Effect.provideService(
        FileSystem.FileSystem,
        FileSystem.makeNoop({
          exists: (file) => Effect.succeed(file.includes(held)),
          makeDirectory: () => Effect.void,
          readFileString: () => Effect.succeed("{}"),
          writeFileString: () => Effect.void,
          remove: () => Effect.void,
        }),
      ),
    );
  },
);

// witness: apps/server/src/zerops/ZeropsAgentAuth.ts |       if (!keptStands) { →       if (keptStands) {
it.effect(
  "RH-KEPTSIGNIN: A restart keeps an agent's sign-in verified before it while its credential and platform flag were not written since, and runs no login check. Breaks: every restart runs each signed-in agent's login check and reads its account again, seconds of a one-core Mate's first minute",
  () => {
    let checks = 0;
    const fileSystem = FileSystem.makeNoop({
      exists: (file) => Effect.succeed(file.endsWith("/.credentials.json")),
      readFileString: (file) =>
        Effect.succeed(
          file === "/state/kept.json"
            ? '{"claude-code":{"checkedAt":5000,"marked":true}}'
            : '{"ZCP_AGENT_OAUTH_CLAUDE_CODE":"true"}',
        ),
      stat: () =>
        Effect.succeed({
          type: "File",
          mtime: Option.some(DateTime.toDateUtc(DateTime.makeUnsafe(1_000))),
        } as FileSystem.File.Info),
    });

    return Effect.gen(function* () {
      const feed = yield* ZeropsAgentAuth.make({
        agentFlag: { markSignedIn: () => Effect.die("Unexpected platform flag write") },
        refreshProviderAuth: () =>
          Effect.sync(() => {
            checks += 1;
            return { status: "authenticated" as const, checkedAt: 9_000 };
          }),
        homeDir: "/mate",
        envStorePath: "/env-store",
        environmentOf: () => Effect.succeed({}),
        keptSignInsPath: "/state/kept.json",
        isZeropsEnvironment: true,
        watch: () => ({ dispose: () => {} }),
      });

      yield* TestClock.adjust("2 seconds");
      expect(checks).toBe(0);
      const { agents } = yield* feed.latest;
      expect(agents.find(({ agentId }) => agentId === "claude-code")).toMatchObject({
        providerAuth: "authenticated",
        verification: { status: "authenticated", checkedAt: 5_000 },
      });
    }).pipe(
      Effect.scoped,
      Effect.provide(Path.layer),
      Effect.provideService(FileSystem.FileSystem, fileSystem),
    );
  },
);

// witness: apps/server/src/zerops/ZeropsAgentAuth.ts | if (!renewed) { → if (false) {
it.effect(
  "RH-KEPTREFUSAL: A login refused before a restart reads refused from the first word, while it is checked again, and a check that finds it working says so. Breaks: the Mate says a dead login is signed in for its first seconds, and tells HQ its state once more after every release",
  () => {
    const fileSystem = FileSystem.makeNoop({
      exists: (file) => Effect.succeed(file.endsWith("/.credentials.json")),
      readFileString: (file) =>
        Effect.succeed(
          file === "/state/kept.json"
            ? '{"claude-code":{"checkedAt":5000,"marked":false,"refused":true}}'
            : '{"ZCP_AGENT_OAUTH_CLAUDE_CODE":"true"}',
        ),
      writeFileString: () => Effect.void,
      stat: () =>
        Effect.succeed({
          type: "File",
          mtime: Option.some(DateTime.toDateUtc(DateTime.makeUnsafe(1_000))),
        } as FileSystem.File.Info),
    });

    return Effect.gen(function* () {
      const feed = yield* ZeropsAgentAuth.make({
        agentFlag: {
          markSignedIn: () =>
            Effect.succeed({ key: "ZCP_AGENT_OAUTH_CLAUDE_CODE", changed: false, migrated: false }),
        },
        refreshProviderAuth: () =>
          Effect.succeed({ status: "authenticated" as const, checkedAt: 9_000 }),
        homeDir: "/mate",
        envStorePath: "/env-store",
        environmentOf: () => Effect.succeed({}),
        keptSignInsPath: "/state/kept.json",
        isZeropsEnvironment: true,
        watch: () => ({ dispose: () => {} }),
      });
      const claude = feed.latest.pipe(
        Effect.map(({ agents }) => agents.find(({ agentId }) => agentId === "claude-code")),
      );

      expect(yield* claude).toMatchObject({
        providerAuth: "unauthenticated",
        verification: { status: "checking" },
      });
      yield* TestClock.adjust("2 seconds");
      expect(yield* claude).toMatchObject({ providerAuth: "authenticated" });
    }).pipe(
      Effect.scoped,
      Effect.provide(Path.layer),
      Effect.provideService(FileSystem.FileSystem, fileSystem),
    );
  },
);

// witness: apps/server/src/zerops/ZeropsAgentAuth.ts | if (unspent.has(key)) continue; → if (key === "") continue;
it.effect(
  "RH-TOKENSPENT: The platform's token flag opens an agent to every member only while the process of the instance that runs carries the token; breaks: with the token missing, empty, blanked in that instance's Settings or never read by that agent, another member's message and another Mate's ask run on the sign-in a colleague left there",
  () => {
    const signer = ZeropsUserId.make("jan-user-id");
    const other = ZeropsUserId.make("eva-user-id");
    const fileSystem = FileSystem.makeNoop({
      exists: () => Effect.succeed(true),
      readFileString: () =>
        Effect.succeed(
          '{"ZCP_AGENT_TOKEN_CLAUDE_CODE":"true","ZCP_AGENT_OAUTH_CLAUDE_CODE":"true","ZCP_AGENT_TOKEN_CODEX":"true","ZCP_AGENT_OAUTH_CODEX":"true"}',
        ),
    });
    // `rows`: each instance's Settings rows, laid over what the server itself was started with.
    const refusals = (
      base: Readonly<Record<string, string>>,
      rows: Readonly<Record<string, Readonly<Record<string, string>>>> = {},
      instanceId = "claudeAgent",
      status: "authenticated" | "unauthenticated" = "authenticated",
    ) =>
      Effect.gen(function* () {
        const feed = yield* ZeropsAgentAuth.make({
          agentFlag: { markSignedIn: () => Effect.die("Unexpected platform flag write") },
          refreshProviderAuth: () => Effect.succeed({ status, checkedAt: 1_000 } as const),
          homeDir: "/mate",
          envStorePath: "/env-store",
          environmentOf: (id) =>
            Effect.succeed(
              instanceProcessEnvironment(
                id,
                Object.entries(rows[id] ?? {}).map(([name, value]) => ({
                  name,
                  value,
                  sensitive: false,
                })),
                base,
              ),
            ),
          isZeropsEnvironment: true,
          watch: () => ({ dispose: () => {} }),
        });
        const of = (agentId: "claude-code" | "codex", id: string, person: ZeropsUserId) =>
          Effect.map(feed.rowOn(agentId, id), (agent) =>
            agent === undefined
              ? "unlisted"
              : (turnRefusal({ agent, signer, person })?.kind ?? "runs"),
          );
        yield* TestClock.adjust("2 seconds");
        return {
          signer: yield* of("claude-code", instanceId, signer),
          other: yield* of("claude-code", instanceId, other),
          otherOnCodex: yield* of("codex", "codex", other),
        };
      }).pipe(
        Effect.scoped,
        Effect.provide(Path.layer),
        Effect.provideService(FileSystem.FileSystem, fileSystem),
      );
    return Effect.gen(function* () {
      const held = { signer: "runs", other: "someone-else", otherOnCodex: "someone-else" };
      expect(yield* refusals({})).toEqual(held);
      expect(yield* refusals({ CLAUDE_CODE_OAUTH_TOKEN: "" })).toEqual(held);
      expect(yield* refusals({ CLAUDE_CODE_OAUTH_TOKEN: "  ", OPENAI_API_KEY: "key" })).toEqual(
        held,
      );
      for (const name of ["CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_API_KEY"])
        expect(yield* refusals({ [name]: "token" })).toEqual({ ...held, other: "runs" });

      // The run gets the instance's own rows over the project's token: a blank one takes it away.
      const key = { ANTHROPIC_API_KEY: "token" };
      for (const value of ["", "   "])
        expect(
          yield* refusals(key, { claudeAgent: { ANTHROPIC_API_KEY: value } }),
          `a row of ${JSON.stringify(value)}`,
        ).toEqual(held);
      const open = { ...held, other: "runs" };
      expect(yield* refusals({}, { claudeAgent: key }), "the token in the row").toEqual(open);
      expect(
        yield* refusals(
          { CLAUDE_CODE_OAUTH_TOKEN: "token" },
          { claudeAgent: { ANTHROPIC_API_KEY: "" } },
        ),
        "another token stays",
      ).toEqual(open);
      // A second instance set up by hand is read by its own rows, never by the default's.
      const second = { claudeAgent: {}, claude_second: { ANTHROPIC_API_KEY: "" } };
      expect(yield* refusals(key, second, "claude_second"), "the second's blank").toEqual(held);
      expect(yield* refusals(key, second), "the default beside it").toEqual(open);
      const blanked = { claudeAgent: { ANTHROPIC_API_KEY: "" }, claude_second: {} };
      expect(
        yield* refusals(key, blanked, "claude_second", "unauthenticated"),
        "the second's token beside a signed-out default",
      ).toMatchObject({ signer: "runs", other: "runs" });
      // A login beyond the default runs on what its home holds, never on the project's token.
      expect(yield* refusals(key, {}, "claudeAgent-work"), "a login of its own").toEqual(held);
    });
  },
);

// witness: apps/server/src/zerops/ZeropsAgentAuth.ts | if (tokensHeld && value && → if (false && value &&
it.effect(
  "RH-TOKENLEFT: A token that came with the project from another organization runs nothing and its agent says so, and the very same value entered in the agent's settings runs it for every member; breaks: the agent reads only signed out though its project sets a token, or the token its people entered again is still refused",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const dir = yield* fs.makeTempDirectoryScoped({ prefix: "mate-left-" });
      const envStorePath = `${dir}/env-store`;
      yield* fs.writeFileString(envStorePath, '{"ZCP_AGENT_TOKEN_CLAUDE_CODE":"true"}');
      const token = { name: "CLAUDE_CODE_OAUTH_TOKEN", value: "oat-same" };
      const inTheProject = () => ({ [token.name]: token.value });
      const person = ZeropsUserId.make("eva-user-id");
      const rowWith = (typed: boolean) =>
        Effect.gen(function* () {
          const base: Record<string, string | undefined> = inTheProject();
          yield* leaveOutHeldTokens(dir, base);
          const feed = yield* ZeropsAgentAuth.make({
            agentFlag: { markSignedIn: () => Effect.die("Unexpected platform flag write") },
            refreshProviderAuth: () =>
              Effect.succeed({ status: "authenticated", checkedAt: 1_000 } as const),
            homeDir: dir,
            envStorePath,
            environmentOf: (id) =>
              Effect.succeed(
                instanceProcessEnvironment(id, typed ? [{ ...token, sensitive: true }] : [], base),
              ),
            tokensHeld: tokensAreHeld(dir).pipe(
              Effect.provideService(FileSystem.FileSystem, fs),
              Effect.provide(Path.layer),
            ),
            isZeropsEnvironment: true,
            watch: () => ({ dispose: () => {} }),
          });
          yield* TestClock.adjust("2 seconds");
          const agent = (yield* feed.rowOn("claude-code", "claudeAgent"))!;
          return {
            runs:
              agent.flagToken && turnRefusal({ agent, signer: undefined, person }) === undefined,
            leftOut: agent.tokenLeftOut,
          };
        }).pipe(Effect.scoped);
      expect(yield* rowWith(false), "before the move").toEqual({ runs: true, leftOut: undefined });
      expect(yield* holdTokens(dir, inTheProject())).toBe(true);
      expect(yield* rowWith(false), "held").toEqual({ runs: false, leftOut: true });
      expect(yield* rowWith(true), "entered again").toEqual({ runs: true, leftOut: undefined });
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsAgentAuth.ts | Effect.andThen(recomputeEnvStore), → Effect.andThen(publish),
it.effect(
  "RH-TOKENGONE: An agent checked again after its token was taken away is open to every member no more, at once; breaks: after a move the other members' messages run on the sign-in a colleague left there until the platform's file is next written",
  () => {
    let environment: Record<string, string> = { CLAUDE_CODE_OAUTH_TOKEN: "token" };
    const fileSystem = FileSystem.makeNoop({
      exists: () => Effect.succeed(true),
      readFileString: () => Effect.succeed('{"ZCP_AGENT_TOKEN_CLAUDE_CODE":"true"}'),
    });
    return Effect.gen(function* () {
      const feed = yield* ZeropsAgentAuth.make({
        agentFlag: { markSignedIn: () => Effect.die("Unexpected platform flag write") },
        refreshProviderAuth: () =>
          Effect.succeed({ status: "authenticated", checkedAt: 1_000 } as const),
        homeDir: "/mate",
        envStorePath: "/env-store",
        environmentOf: () => Effect.succeed(environment),
        isZeropsEnvironment: true,
        watch: () => ({ dispose: () => {} }),
      });
      const open = Effect.map(
        feed.latest,
        ({ agents }) => agents.find(({ agentId }) => agentId === "claude-code")?.flagToken,
      );
      yield* TestClock.adjust("2 seconds");
      expect(yield* open).toBe(true);
      environment = {};
      yield* feed.recheckNow("claude-code");
      expect(yield* open).toBe(false);
    }).pipe(
      Effect.scoped,
      Effect.provide(Path.layer),
      Effect.provideService(FileSystem.FileSystem, fileSystem),
    );
  },
);

// witness: apps/server/src/zerops/ZeropsAgentAuth.ts | if (!wasOAuth && isOAuth && marking) yield* → if (!wasOAuth && isOAuth && !marking) yield*
it.effect(
  "RH-FLAGSTANDS: A sign-in is registered once its row stands in the Mate's environment, though Zerops never ends the process that wrote it; breaks: an hour after a card said Authorized it says the registration failed, and no later sign-in of that agent is checked until then",
  () => {
    let store = "{}";
    let storeChanged = () => {};
    const fileSystem = FileSystem.makeNoop({
      exists: (file) => Effect.succeed(file.endsWith("/.credentials.json")),
      readFileString: () => Effect.sync(() => store),
    });
    return Effect.gen(function* () {
      const feed = yield* ZeropsAgentAuth.make({
        agentFlag: {
          markSignedIn: (_agentId, onAccepted) =>
            (onAccepted?.({ id: "process-1", status: "RUNNING" }) ?? Effect.void).pipe(
              Effect.andThen(Effect.sleep("1 hour")),
              Effect.andThen(Effect.fail(new ZeropsAgentFlagError({ reason: "not finished" }))),
            ),
        },
        refreshProviderAuth: () =>
          Effect.succeed({ status: "authenticated", checkedAt: 1_000 } as const),
        homeDir: "/mate",
        envStorePath: "/env-store/env.json",
        environmentOf: () => Effect.succeed({}),
        isZeropsEnvironment: true,
        watch: (target, _fallback, onChange) => {
          if (target.startsWith("/env-store")) storeChanged = onChange;
          return { dispose: () => {} };
        },
      });
      const claude = feed.latest.pipe(
        Effect.map(({ agents }) => agents.find(({ agentId }) => agentId === "claude-code")),
      );
      yield* TestClock.adjust("5 seconds");
      expect(yield* claude).toMatchObject({ registration: { status: "accepted" } });
      store = '{"ZCP_AGENT_OAUTH_CLAUDE_CODE":"true"}';
      storeChanged();
      yield* TestClock.adjust("2 hours");
      expect(yield* claude).toMatchObject({
        state: "authorized",
        registration: { status: "registered" },
      });
    }).pipe(
      Effect.scoped,
      Effect.provide(Path.layer),
      Effect.provideService(FileSystem.FileSystem, fileSystem),
    );
  },
);

const keyLogins = (hold: "save" | "remove") =>
  Effect.gen(function* () {
    const started = yield* Deferred.make<void>();
    const resume = yield* Deferred.make<void>();
    const pause = Effect.andThen(Deferred.succeed(started, undefined), Deferred.await(resume));
    const store = yield* memorySignInStore();
    const first = ZeropsUserId.make("u-first");
    const next = ZeropsUserId.make("u-next");
    const instances: Record<string, ProviderInstanceConfig> = {};
    const changes = yield* Queue.unbounded<Readonly<Record<string, ProviderInstanceConfig>>>();
    const homes = new Set<string>();
    const fs = FileSystem.makeNoop({
      makeDirectory: (path) =>
        Effect.sync(() => {
          homes.add(path);
        }),
      readFileString: () => Effect.succeed("{}"),
      writeFileString: () => Effect.void,
      remove: (path) =>
        Effect.andThen(
          hold === "remove" ? pause : Effect.void,
          Effect.sync(() => {
            homes.delete(path);
          }),
        ),
    });
    const logins = yield* ZeropsLogins.make({
      homeDir: "/test",
      isZeropsEnvironment: true,
      readInstances: Effect.sync(() => ({ ...instances })),
      instanceChanges: Stream.fromQueue(changes),
      editInstances: (decide) =>
        Effect.gen(function* () {
          const [edit, answer] = yield* decide(instances);
          if (edit?.kind === "add") instances[edit.instanceId] = edit.instance;
          if (edit?.kind === "remove") delete instances[edit.instanceId];
          yield* Queue.offer(changes, { ...instances });
          return [{ ...instances }, answer] as const;
        }),
      signIns: {
        ...store,
        save: (id, record, move) =>
          Effect.andThen(
            hold === "save" && record?.by === first ? pause : Effect.void,
            store.save(id, record, move),
          ),
      },
      readSigners: store.load.pipe(
        Effect.map((all) =>
          Object.fromEntries(Object.entries(all).map(([id, record]) => [id, record.by])),
        ),
      ),
      verify: () => Effect.die("Unexpected key check"),
      watch: () => ({ dispose: () => {} }),
    }).pipe(Effect.provideService(FileSystem.FileSystem, fs));
    const add = (by: ZeropsUserId, apiKey: string) =>
      logins.add(
        { agent: "claude-code", kind: "apiKey", label: "work", apiKey },
        zeropsSubjectOf(by),
      );
    return {
      logins,
      homes,
      next,
      started: Deferred.await(started),
      resume: Deferred.succeed(resume, undefined),
      original: add(first, "fake-first-key"),
      replacement: add(next, "fake-next-key"),
    };
  });

// witness: apps/server/src/zerops/ZeropsLogins.ts | yield* signIns.save(id, { by }); → yield* sync(next); yield* signIns.save(id, { by });
it.effect(
  "RH-KEY-REUSE: A key appears only with its signer and a delayed save cannot name a replacement under the same label",
  () =>
    Effect.gen(function* () {
      const keys = yield* keyLogins("save");
      const original = yield* keys.original.pipe(Effect.forkScoped);
      yield* keys.started;
      yield* TestClock.adjust("1 millis");
      const visible = yield* keys.logins.latest;
      const reuse = yield* keys.logins
        .forget("claudeAgent-work")
        .pipe(Effect.andThen(keys.replacement), Effect.forkScoped);
      yield* TestClock.adjust("1 millis");
      yield* keys.resume;
      const { id } = yield* Fiber.join(original);
      expect(yield* Fiber.join(reuse)).toEqual({ id });
      expect(yield* keys.logins.latest).toMatchObject([{ id, signedInBy: keys.next }]);
      expect(visible).toEqual([]);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsLogins.ts | writeLock.withPermits(1)( → Effect.suspend(() =>
it.effect(
  "RH-KEY-HOME: Removing a key leaves the home of a new key added under the same label intact",
  () =>
    Effect.gen(function* () {
      const keys = yield* keyLogins("remove");
      const { id } = yield* keys.original;
      const removal = yield* keys.logins.forget(id).pipe(Effect.forkScoped);
      yield* keys.started;
      const replacement = yield* keys.replacement.pipe(Effect.forkScoped);
      yield* TestClock.adjust("1 millis");
      yield* keys.resume;
      yield* Fiber.join(removal);
      expect(yield* Fiber.join(replacement)).toEqual({ id });
      const login = yield* keys.logins.resolve(id);
      expect(login && keys.homes.has(login.home)).toBe(true);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsLogins.ts | yield* Ref.update(logins, (listed) => [ → yield* Ref.update(logins, (listed) => true ? listed : [
it.effect(
  "RH-KEY-UNSIGNED: A turn that names a key while its signer is being saved meets that key, never the agent's default login",
  () =>
    Effect.gen(function* () {
      const keys = yield* keyLogins("save");
      const adding = yield* keys.original.pipe(Effect.forkScoped);
      yield* keys.started;
      const met = yield* keys.logins.resolve("claudeAgent-work");
      yield* keys.resume;
      const { id } = yield* Fiber.join(adding);
      expect(met?.id).toBe(id);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsLogins.ts | (was !== undefined && watchers.get(id) !== was) → false
it.effect(
  "RH-KEY-LATE-REMOVAL: A removal that ended late leaves the key another person added under the same label",
  () =>
    Effect.gen(function* () {
      const keys = yield* keyLogins("save");
      const adding = yield* keys.original.pipe(Effect.forkScoped);
      yield* keys.started;
      yield* keys.resume;
      const { id } = yield* Fiber.join(adding);
      const standing = yield* keys.logins.standing(id);
      yield* keys.logins.forget(id, standing);
      yield* keys.replacement;
      const late = yield* Effect.flip(keys.logins.forget(id, standing));
      expect(late.reason).toBe("unknown-login");
      expect(yield* keys.logins.latest).toMatchObject([{ id, signedInBy: keys.next }]);
    }).pipe(Effect.scoped),
);
