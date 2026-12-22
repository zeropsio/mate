import { expect, it } from "@effect/vitest";
import { ProviderDriverKind } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as PlatformError from "effect/PlatformError";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as ZeropsAgentAuth from "./ZeropsAgentAuth.ts";
import * as ZeropsLogins from "./ZeropsLogins.ts";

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
        isZeropsEnvironment: true,
        watch,
      });
      const extras = yield* ZeropsLogins.make({
        isZeropsEnvironment: true,
        homeDir: home,
        readInstances: Effect.succeed(instances),
        instanceChanges: Stream.empty,
        writeInstances: () => Effect.void,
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
