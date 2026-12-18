import { expect, it } from "@effect/vitest";
import { ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";

import {
  CREW_KEEPS_MCP,
  claudeMcpControl,
  claudeQueryStarted,
  codexMcpControl,
  codexMcpStartupSettled,
  loopbackRedirect,
  makeCodexMcpReadiness,
  mcpSessionId,
  openCodeMcpControl,
  signingLogin,
  type ClaudeMcpQuery,
  type CodexMcpRuntime,
  type OpenCodeMcpClient,
  type ProviderAdapterMcp,
} from "./mcpLive.ts";

const signIn = (redirect: string) =>
  `https://auth.example.com/authorize?client_id=mate&redirect_uri=${encodeURIComponent(redirect)}`;

// witness: apps/server/src/spi/mcpControl.ts | redirect.protocol === "http:" && LOOPBACK_HOSTS.has(redirect.hostname) → redirect.protocol === "http:" || LOOPBACK_HOSTS.has(redirect.hostname)
it("SP4: A remote MCP server's sign-in is answered by a listener in the container only when its redirect is a plain-http loopback address; any other goes back through the Mate's page", () => {
  const redirects = [
    "http://127.0.0.1:40123/callback",
    "http://localhost:40123/callback",
    "http://[::1]:40123/callback",
    "https://127.0.0.1:40123/callback",
    "http://mate.example.com/oauth/callback",
    "https://mate.example.com/oauth/callback",
  ];
  expect(redirects.map((redirect) => loopbackRedirect(signIn(redirect))?.href ?? null)).toEqual([
    "http://127.0.0.1:40123/callback",
    "http://localhost:40123/callback",
    "http://[::1]:40123/callback",
    null,
    null,
    null,
  ]);
  // A sign-in that names no redirect has no listener here either.
  expect(loopbackRedirect("https://auth.example.com/authorize?client_id=mate")).toBeUndefined();
});

/** A running Codex session, counting its reloads; its sign-in redirects to its own listener. */
const codexSession = (threadId: string, profiled: boolean) => {
  const seen = { logins: 0, reloads: 0 };
  const runtime: CodexMcpRuntime = {
    loginMcpServer: () =>
      Effect.sync(() => {
        seen.logins += 1;
        return {
          kind: "open" as const,
          authorizationUrl: signIn("http://127.0.0.1:40123/callback"),
          completed: Effect.void,
          settled: Effect.void,
        };
      }),
    reloadMcpServers: Effect.sync(() => {
      seen.reloads += 1;
    }),
  };
  return { threadId: ThreadId.make(threadId), session: { id: threadId, runtime, profiled }, seen };
};

const codexControl = (running: ReadonlyArray<ReturnType<typeof codexSession>>) =>
  codexMcpControl({
    get: (threadId) => running.find((each) => each.threadId === threadId)?.session,
    all: () => running.map((each) => each.session),
  });

const landedAt = new URL("http://127.0.0.1:40123/callback?code=c1");

// witness: apps/server/src/spi/mcpControl.ts | return session === undefined ? Effect.fail(NOT_RUNNING) : Effect.succeed(session); → return session === undefined || session.profiled ? Effect.fail(NOT_RUNNING) : Effect.succeed(session);
it.effect(
  "SP-CREWSIGNIN: An agent that runs only in a crewmate's conversation signs in to a server through that conversation's session, while Reconnect and turning a server on or off there stay refused; breaks: a crew's Codex can never be signed in",
  () =>
    Effect.gen(function* () {
      const crew = codexSession("crew-1", true);
      const control = codexControl([crew]);
      const started = yield* Effect.exit(
        control.signIn!(undefined, "figma", undefined).pipe(
          Effect.map((start) => (start.kind === "signed-in" ? start.kind : start.url)),
        ),
      );
      expect(started).toEqual(Exit.succeed(signIn("http://127.0.0.1:40123/callback")));
      expect(crew.seen.logins).toBe(1);
      expect(yield* Effect.flip(control.reconnect(crew.threadId, "figma"))).toBe(CREW_KEEPS_MCP);
      expect(yield* Effect.flip(control.setEnabled(crew.threadId, "figma", false))).toBe(
        CREW_KEEPS_MCP,
      );
    }),
);

/** Signs in through `threadId`'s session, lands, and runs the refresh of the others. */
const signInAndRefresh = (control: ProviderAdapterMcp, threadId: ThreadId) =>
  Effect.gen(function* () {
    const started = yield* control.signIn!(threadId, "figma", undefined);
    if (started.kind === "signed-in") return yield* started.refresh;
    yield* started.finish(landedAt);
    yield* started.refresh;
  });

// witness: apps/server/src/spi/mcpControl.ts | codexReloadSignedIn(othersThan(sessions.all(), signing), name), → codexReloadSignedIn(unprofiled(sessions.all()), name),
it.effect(
  "SP-CREWREFRESH: A sign-in finished in one Codex session reloads every other running session of that login, a crewmate's included, so each uses the new sign-in; breaks: the crew's builders keep asking to sign in after the person did",
  () =>
    Effect.gen(function* () {
      const mine = codexSession("mine", false);
      const crew = codexSession("crew-1", true);
      yield* signInAndRefresh(codexControl([mine, crew]), mine.threadId);
      expect([mine.seen.logins, crew.seen.reloads]).toEqual([1, 1]);
    }),
);

// witness: apps/server/src/spi/mcpControl.ts | Effect.as(Effect.suspend(() => codexReload(everyConnection(sessions.all()), name))), → Effect.as(Effect.suspend(() => codexReload(unprofiled(sessions.all()), name))),
it.effect(
  "SP-SIGNOUTREFRESH: A sign-out through one Codex session reloads every running session of that login, a crewmate's included, so none keeps using the dropped sign-in; breaks: a crewmate goes on working as the person after they signed out",
  () =>
    Effect.gen(function* () {
      const mine = codexSession("mine", false);
      const crew = codexSession("crew-1", true);
      const runtime: CodexMcpRuntime = {
        ...mine.session.runtime,
        logoutMcpServer: () => Effect.void,
      };
      const control = codexControl([
        { ...mine, session: { id: "mine", runtime, profiled: false } },
        crew,
      ]);
      const refresh = yield* control.signOut!(mine.threadId, "figma");
      yield* refresh;
      expect(crew.seen.reloads).toBe(1);
    }),
);

/** A running Claude query reporting the server in `state`, counting its reconnects. */
const claudeSession = (threadId: string, profiled: boolean, state: string) => {
  const seen = { reconnects: 0 };
  const runtime: ClaudeMcpQuery = {
    mcpServerStatus: async () => [{ name: "figma", status: state }],
    reconnectMcpServer: async () => {
      seen.reconnects += 1;
    },
    mcpAuthenticate: async () => ({
      requiresUserAction: true,
      authUrl: "https://figma.example/oauth/authorize",
      callbackExpected: true,
    }),
    mcpSubmitOAuthCallbackUrl: async () => undefined,
  };
  return { threadId: ThreadId.make(threadId), session: { id: threadId, runtime, profiled }, seen };
};

// witness: apps/server/src/spi/mcpControl.ts | claudeRefreshOthers(othersThan(sessions.all(), signing), name, ASKING), → claudeRefreshOthers(unprofiled(sessions.all()), name, ASKING),
it.effect(
  "SP-CLAUDEREFRESH: A sign-in finished in one Claude Code conversation reconnects the server in every other conversation of that login that still asks for one, a crewmate's included, and leaves connected ones alone; breaks: the crew's Claude keeps asking to sign in after the person did",
  () =>
    Effect.gen(function* () {
      const mine = claudeSession("mine", false, "needs-auth");
      const crew = claudeSession("crew-1", true, "needs-auth");
      const other = claudeSession("other", false, "connected");
      const running = [mine, crew, other];
      const control = claudeMcpControl({
        get: (threadId) => running.find((each) => each.threadId === threadId)?.session,
        all: () => running.map((each) => each.session),
      });
      yield* signInAndRefresh(control, mine.threadId);
      expect(running.map((each) => each.seen.reconnects)).toEqual([0, 1, 0]);
    }),
);

/**
 * A running OpenCode conversation on `server`, reporting the server in `status` and counting its
 * connects. As the adapter does, it hands out a new client each time its session is read.
 */
const openCodeSession = (
  threadId: string,
  profiled: boolean,
  status: string,
  server: string = threadId,
) => {
  const seen = { connects: 0 };
  const client = (): OpenCodeMcpClient => ({
    status: async () => ({ figma: { status } }),
    connect: async () => {
      seen.connects += 1;
    },
    disconnect: async () => undefined,
    add: async () => undefined,
    startAuth: async () => ({
      authorizationUrl: signIn("http://127.0.0.1:19876/mcp/oauth/callback"),
    }),
    finishAuth: async () => undefined,
  });
  return {
    threadId: ThreadId.make(threadId),
    get session() {
      return { id: threadId, runtime: client(), profiled, shareKey: server };
    },
    seen,
  };
};

const openCodeControl = (running: ReadonlyArray<ReturnType<typeof openCodeSession>>) =>
  openCodeMcpControl({
    get: (threadId) => running.find((each) => each.threadId === threadId)?.session,
    all: () => running.map((each) => each.session),
  });

// witness: apps/server/src/spi/mcpControl.ts | openCodeRefreshOthers(othersThan(sessions.all(), signing), name, ASKING), → openCodeRefreshOthers(unprofiled(sessions.all()), name, ASKING),
it.effect(
  "SP-OPENCODEREFRESH: A sign-in finished on one OpenCode server connects the server again on every other server of that login that still asks for one, a crewmate's included, and leaves one turned off alone; breaks: the crew's OpenCode keeps asking to sign in after the person did",
  () =>
    Effect.gen(function* () {
      const mine = openCodeSession("mine", false, "needs_auth");
      const crew = openCodeSession("crew-1", true, "needs_auth");
      const off = openCodeSession("off", false, "disabled");
      const running = [mine, crew, off];
      yield* signInAndRefresh(openCodeControl(running), mine.threadId);
      expect(running.map((each) => each.seen.connects)).toEqual([0, 1, 0]);
    }),
);

// witness: apps/server/src/spi/mcpControl.ts | target.instanceId === undefined || own?.instanceId === target.instanceId → target.instanceId === undefined || own !== undefined
it("SP-LOGINROUTE: A sign-in for a login goes through the conversation's session only when the conversation runs on that login, else through the login's own running sessions; with no login named it is the conversation's; breaks: a press for the crew's second Claude login signs in the main one, already signed in, and every press repeats", () => {
  const main = { instanceId: "claudeAgent" };
  const crew = { instanceId: "claude-crew" };
  const thread = ThreadId.make("main");
  const route = (instanceId: string | undefined) => {
    const signing = signingLogin({ instanceId, threadId: thread }, main, [main, crew]);
    return signing === undefined ? null : [signing.login.instanceId, signing.threadId ?? null];
  };
  expect([route("claude-crew"), route("claudeAgent"), route(undefined), route("gone")]).toEqual([
    ["claude-crew", null],
    ["claudeAgent", thread],
    ["claudeAgent", thread],
    null,
  ]);
});

// witness: apps/server/src/spi/mcpControl.ts | Effect.sync(() => sessions().some((session) => session.id === signing.id)); → Effect.sync(() => sessions().some((session) => session.runtime === signing.runtime));
it.effect(
  "SP-OPENCODEJOIN: An OpenCode sign-in counts as running while its conversation runs, though each read of the conversation hands out a new client, and stops once the conversation ends; breaks: every second press on OpenCode starts a sign-in anew and the first page's landing is refused",
  () =>
    Effect.gen(function* () {
      const mine = openCodeSession("mine", false, "needs_auth");
      const running = [mine];
      const started = yield* openCodeControl(running).signIn!(mine.threadId, "figma", undefined);
      if (started.kind !== "open") return yield* Effect.die("the sign-in didn't open");
      const whileRunning = yield* started.live;
      running.pop();
      expect([whileRunning, yield* started.live]).toEqual([true, false]);
    }),
);

// witness: apps/server/src/spi/mcpControl.ts | everyConnection(sessions.filter((session) => connectionOf(session) !== connectionOf(signing))); → everyConnection(sessions.filter((session) => session.id !== signing.id));
it.effect(
  "SP-OPENCODESERVER: A sign-in on one OpenCode server leaves the other conversations on that server alone, since they share its connection, and connects the server again on another server; breaks: the server that just signed in is disconnected and connected again",
  () =>
    Effect.gen(function* () {
      const mine = openCodeSession("mine", false, "needs_auth", "server-1");
      const beside = openCodeSession("beside", false, "needs_auth", "server-1");
      const elsewhere = openCodeSession("elsewhere", false, "needs_auth", "server-2");
      const running = [mine, beside, elsewhere];
      yield* signInAndRefresh(openCodeControl(running), mine.threadId);
      expect(running.map((each) => each.seen.connects)).toEqual([0, 0, 1]);
    }),
);

// witness: apps/server/src/spi/mcpControl.ts | return update.status === "ready"; → return update.status !== "starting";
it("SP-CODEXSETTLED: A Codex server came back from a sign-in only when its startup status reads ready, never while it starts, on a failure (Codex sends one with no reason for a server still not signed in) or a start cancelled for a newer one; breaks: the list after a sign-in is read while the server still asks for one, and the card offers Sign in again", () => {
  const rows: ReadonlyArray<readonly [string, boolean]> = [
    ["ready", true],
    ["starting", false],
    ["failed", false],
    ["cancelled", false],
  ];
  expect(rows.map(([status]) => [status, codexMcpStartupSettled({ status })])).toEqual(rows);
});

// witness: apps/server/src/spi/mcpControl.ts | return `${threadId}#${String(generation)}`; → return threadId;
it.effect(
  "SP-SESSIONRESTART: A sign-in started through a session reads as still able to take its landing while that session runs, and no longer once the session was restarted on the same thread; breaks: a press after a restart hands out the dead page of the session before, whose landing then fails",
  () =>
    Effect.gen(function* () {
      const threadId = ThreadId.make("thread-1");
      const first = codexSession(threadId, false);
      const firstStart = {};
      const running = { record: firstStart, session: first.session };
      const control = codexMcpControl({
        get: () => ({ ...running.session, id: mcpSessionId(threadId, running.record) }),
        all: () => [{ ...running.session, id: mcpSessionId(threadId, running.record) }],
      });
      const started = yield* control.signIn!(threadId, "figma", undefined);
      if (started.kind !== "open") return yield* Effect.die("no page");
      const whileRunning = yield* started.live;
      running.record = {};
      running.session = codexSession(threadId, false).session;
      expect([whileRunning, yield* started.live]).toEqual([true, false]);
    }),
);

// witness: apps/server/src/spi/mcpControl.ts | return server === undefined || !ASKING.includes(server.state) → return server === undefined
it.effect(
  "SP-CODEXOFFWAIT: After a Codex sign-in, a session of the login whose server is off is reloaded without waiting for that server to come back, while one whose server still asks for a sign-in is waited on; breaks: every sign-in on a login with a crewmate that has the server off answers 10 seconds late",
  () =>
    Effect.gen(function* () {
      const reloads: string[] = [];
      const session = (id: string, runtimeStatus: string) => {
        const readiness = makeCodexMcpReadiness();
        const runtime: CodexMcpRuntime = {
          listMcpServers: Effect.succeed({ data: [{ name: "figma", runtimeStatus }] }),
          reloadMcpServers: Effect.sync(() => {
            reloads.push(id);
          }),
          mcpReadiness: readiness,
          loginMcpServer: () =>
            Effect.succeed({
              kind: "open" as const,
              authorizationUrl: signIn("http://127.0.0.1:40123/callback"),
              completed: Effect.void,
              settled: Effect.void,
            }),
        };
        return { id, runtime, profiled: id !== "signing", readiness };
      };
      const sessions = [
        session("signing", "authenticationRequired"),
        session("off", "disabled"),
        session("asking", "authenticationRequired"),
      ];
      const control = codexMcpControl({
        get: (id) => sessions.find((each) => each.id === id),
        all: () => sessions,
      });
      const started = yield* control.signIn!(ThreadId.make("signing"), "figma", undefined);
      if (started.kind === "signed-in") return yield* Effect.die("no sign-in to finish");
      const refreshed = yield* Effect.forkChild(started.refresh);
      for (let turn = 0; turn < 20; turn += 1) yield* Effect.yieldNow;
      const beforeAsking = refreshed.pollUnsafe();
      yield* sessions[2]!.readiness.heard({ name: "figma", status: "ready" });
      for (let turn = 0; turn < 20; turn += 1) yield* Effect.yieldNow;
      expect([reloads.toSorted(), beforeAsking, refreshed.pollUnsafe()?._tag]).toEqual([
        ["asking", "off"],
        undefined,
        "Success",
      ]);
    }),
);

// witness: apps/server/src/spi/mcpControl.ts | const servers = claudeServerSet(claudeStartServers.get(query) ?? {}, next); → const servers = claudeServerSet({}, next);
it.effect(
  "SP-CLAUDESTARTSET: A server added or removed in a running Claude conversation is handed to it beside every server it started with (zcp's and its own tools, as they were), and an added one named like a started one leaves the started one in place; breaks: adding a server drops the Mate's own tools and zerops from the conversation",
  () =>
    Effect.gen(function* () {
      const handed: Array<Readonly<Record<string, unknown>>> = [];
      const query: ClaudeMcpQuery = {
        setMcpServers(servers) {
          handed.push(servers);
          return Promise.resolve();
        },
      };
      const zerops = { command: "zcp", args: ["serve"], alwaysLoad: true };
      const crew = { type: "sdk", name: "crew", instance: {} };
      claudeQueryStarted(query, { zerops, crew });
      const session = { id: "s1", runtime: query, profiled: false };
      const control = claudeMcpControl({ get: () => session, all: () => [session] });
      const linear = { type: "http", url: "https://mcp.linear.app/mcp" };
      yield* control.configChanged({ kind: "added", name: "linear", entry: linear });
      yield* control.configChanged({ kind: "added", name: "crew", entry: linear });
      yield* control.configChanged({ kind: "removed", name: "linear" });
      expect(handed).toEqual([
        { zerops, crew, linear },
        { zerops, crew, linear },
        { zerops, crew },
      ]);
      expect(handed.every((servers) => servers.crew === crew)).toBe(true);
    }),
);
