import {
  makeAccountStore,
  makeHqExecutor,
  runningScope,
  type OperationExecutor,
} from "@t3tools/client-runtime/data";
import { liveZerops, ORG, seedHqNavigation } from "@t3tools/client-runtime/data/fixtures";
import { makeHqApi } from "@t3tools/client-runtime/zerops/hq";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";
import { kitExecutors } from "~/design/mount";
import { accessChangePress } from "~/zerops/accessChangePress";
import { forgetRemoval, removalKey } from "./pressAttempt";
import { accountOperations } from "~/zerops/accountOperations";
import { finishZeropsWrite } from "~/zerops/zeropsWrite";

/** The press and the four times it is sent again by itself. */
const UNANSWERED = 5;

/** A press run to its end, with the waits between its sendings passed over. */
async function pressed<T>(press: () => Promise<T>): Promise<T> {
  const wait = globalThis.setTimeout;
  globalThis.setTimeout = ((then: () => void) => wait(then, 0)) as typeof setTimeout;
  try {
    return await press();
  } finally {
    globalThis.setTimeout = wait;
  }
}

// witness: apps/web/src/zerops/accountOperations.ts | JSON.stringify(body), randomUUID, open); → JSON.stringify(body), randomUUID, () => true);
it("CDS17: A press repeated after its answer was lost goes under the same request id and asks HQ again, and a press after HQ answered goes under a new one; breaks: a second press starts a second operation, or a press after an answer reuses the finished request", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const sent: string[] = [];
  let lost = UNANSWERED;
  const submit: OperationExecutor["submit"] = (id) => {
    sent.push(id);
    if (lost-- > 0) return Effect.fail({ outcome: "uncertain-acceptance", message: "No answer." });
    return Effect.succeed({
      requestId: id,
      operationId: id,
      executor: "hq",
      affected: [],
      handles: [],
      acceptance: { kind: "accepted" },
      outcome: { kind: "succeeded", evidence: "HQ set it." },
    } as const);
  };
  const operations = accountOperations(store, registry, {
    ...kitExecutors,
    hq: { ...kitExecutors.hq, submit },
  });
  const intent = {
    kind: "set-new-work-start",
    orgId: "example",
    appId: "shop",
    value: "main",
  } as const;

  const first = await pressed(() => operations.press(intent));
  expect(first.progress.stage).toBe("uncertain");
  const again = await operations.press(intent);
  expect(again.requestId).toBe(first.requestId);
  const under = Array.from({ length: UNANSWERED + 1 }, () => first.requestId);
  expect(sent).toEqual(under);
  expect(again.progress.stage).not.toBe("uncertain");

  const next = await operations.press(intent);
  expect(next.requestId).not.toBe(first.requestId);
  expect(sent).toEqual([...under, next.requestId]);
});

// witness: apps/web/src/zerops/accountOperations.ts | stage === "unknown" || → stage === "done" ||
it("CDS18: A press whose request id a screen read first goes under that id, and presses on two repositories of one application hold an id each; breaks: a repository's row follows a request that was never sent, or a press on one repository asks about another's", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const sent: string[] = [];
  const submit: OperationExecutor["submit"] = (id) => {
    sent.push(id);
    return Effect.succeed({
      requestId: id,
      operationId: id,
      executor: "hq",
      affected: [],
      handles: [],
      acceptance: { kind: "accepted" },
      outcome: { kind: "succeeded", evidence: "HQ disconnected it." },
    } as const);
  };
  const operations = accountOperations(store, registry, {
    ...kitExecutors,
    hq: { ...kitExecutors.hq, submit },
  });
  const disconnect = (repo: string) =>
    ({
      kind: "disconnect-git-remote",
      orgId: "example",
      appId: "shop",
      repo,
      seen: null,
    }) as const;

  const { requestId } = operations.pressId(disconnect("app"));
  const other = operations.pressId(disconnect("eval3")).requestId;
  await operations.press(disconnect("app"));
  await operations.press(disconnect("eval3"));
  expect(other).not.toBe(requestId);
  expect(sent).toEqual([requestId, other]);
});

// witness: apps/web/src/zerops/accountOperations.ts |     if (body.orgId !== undefined && body.link !== undefined) →     if (body.orgId === undefined && body.link !== undefined)
it("CDS-ONEPRESS: A change's press of any kind made on one surface is the press every surface of that change follows, the newest one, and no other change's; breaks: an Accept or a Merge pressed in Needs you leaves the change's card offering it again while it is on its way", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const operations = accountOperations(store, registry, kitExecutors);
  const change = (number: number) =>
    ({ orgId: "example", link: { appId: "shop", number } }) as const;
  const last = (number: number) => registry.get(operations.lastChangePressOf(change(number)));
  const before = last(12);
  const accept = operations.pressId({
    ...change(12),
    kind: "accept-revision",
    expectedHeads: { web: "b".repeat(40) },
    expectedText: "text-2",
    wish: "change",
  });
  const accepted = last(12);
  const merge = operations.pressId({
    ...change(12),
    kind: "merge-reviewed-change",
    expectedVersion: 2,
  });
  expect([before, accepted, last(12), last(11)]).toEqual([
    null,
    { requestId: accept.requestId, kind: "accept-revision" },
    { requestId: merge.requestId, kind: "merge-reviewed-change" },
    null,
  ]);
});

// witness: apps/web/src/zerops/accountOperations.ts |       if (attempt === null || attempt.body !== body) return null; → if (attempt === null) return null;
it("CDS-ACTOF: A refused Continue shows its refusal on that operation's press, and another operation's press in the same application stays as it was; breaks: a press HQ refused says nothing, or one operation's refusal shows on another's Continue", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const submit: OperationExecutor["submit"] = (id) =>
    Effect.succeed({
      requestId: id,
      operationId: id,
      executor: "hq",
      affected: [],
      handles: [],
      acceptance: { kind: "refused", reason: "HQ is ending it." },
      outcome: { kind: "failed", evidence: "HQ refused" },
    } as const);
  const operations = accountOperations(store, registry, {
    ...kitExecutors,
    hq: { ...kitExecutors.hq, submit },
  });
  const go = (id: string) =>
    ({ kind: "continue-operation", orgId: "example", id, appId: "shop" }) as const;
  expect(registry.get(operations.actOf(go("op-1")))).toBeNull();
  await operations.press(go("op-1"));
  expect(registry.get(operations.actOf(go("op-1")))).toMatchObject({ stage: "failed" });
  expect(registry.get(operations.actOf(go("op-2")))).toBeNull();
});

// witness: apps/web/src/zerops/accountOperations.ts | body.kind === "continue-operation" || body.kind → body.kind === "end-operation" || body.kind
it("CDS-CONTINUEEACH: Each stopped operation's Continue is its own press: a second one pressed while the first is on its way leaves it on its way, and the first one's refusal still shows; breaks: Continue on one operation frees the other's button and hides why it was refused", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const answers: Array<() => void> = [];
  const submit: OperationExecutor["submit"] = (id) =>
    Effect.promise(() => new Promise<void>((resolve) => answers.push(resolve))).pipe(
      Effect.as({
        requestId: id,
        operationId: id,
        executor: "hq",
        affected: [],
        handles: [],
        acceptance: { kind: "refused", reason: "Sign in again." },
        outcome: { kind: "failed", evidence: "HQ refused" },
      } as const),
    );
  const operations = accountOperations(store, registry, {
    ...kitExecutors,
    hq: { ...kitExecutors.hq, submit },
  });
  const go = (id: string) =>
    ({ kind: "continue-operation", orgId: "example", id, row: true }) as const;
  const first = operations.press(go("op-1"));
  const second = operations.press(go("op-2"));
  expect(registry.get(operations.actOf(go("op-1")))).toMatchObject({ stage: "working" });
  answers[0]?.();
  await first;
  expect(registry.get(operations.actOf(go("op-1")))).toMatchObject({ stage: "failed" });
  expect(registry.get(operations.actOf(go("op-2")))).toMatchObject({ stage: "working" });
  answers[1]?.();
  await second;
});

// witness: apps/web/src/zerops/accountOperations.ts |       ...(body.appId !== undefined && typeof body.name === "string" ? [body.name] : []), → ...[],
it("CDS-STAGE-UPDATE-EACH: Each Stage's Update is its own press: Update pressed on a second Stage while the first is on its way leaves the first on its way, and each ends on its own answer; breaks: Update B pressed while A builds silently does nothing, or A's Update stops showing once B is pressed", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const answers = new Map<string, () => void>();
  const submit: OperationExecutor["submit"] = (id) =>
    Effect.promise(
      () =>
        new Promise<void>((resolve) => {
          answers.set(id, resolve);
        }),
    ).pipe(
      Effect.as({
        requestId: id,
        operationId: id,
        executor: "hq",
        affected: [],
        handles: [],
        acceptance: { kind: "accepted" },
        outcome: { kind: "succeeded", evidence: "HQ builds it." },
      } as const),
    );
  const operations = accountOperations(store, registry, {
    ...kitExecutors,
    hq: { ...kitExecutors.hq, submit },
  });
  const update = (name: string) =>
    ({ kind: "update-stage", orgId: "example", appId: "shop", name }) as const;
  const first = operations.press(update("stage"));
  const second = operations.press(update("stage-2"));
  expect(answers.size).toBe(2);
  expect(registry.get(operations.actOf(update("stage")))).toMatchObject({ stage: "working" });
  expect(registry.get(operations.actOf(update("stage-2")))).toMatchObject({ stage: "working" });
  answers.get(operations.pressId(update("stage")).requestId)?.();
  await first;
  expect(registry.get(operations.actOf(update("stage")))?.stage).not.toBe("working");
  expect(registry.get(operations.actOf(update("stage-2")))).toMatchObject({ stage: "working" });
  for (const answer of answers.values()) answer();
  await second;
});

// witness: apps/web/src/zerops/accountOperations.ts | ...(body.kind === "start-access-changes" → ...(body.kind === "ask-read-access"
it("CDS-ACCESSAGAIN: An access choice pressed again after a lost answer goes to HQ as the same change, also after a press for another person, and each change of one start keeps its own id; breaks: a repeated press is a second access change, or a choice for one person forgets the lost press for another", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const sent: Array<ReadonlyArray<{ id: string; change: unknown }>> = [];
  let lost = 2 * UNANSWERED;
  const submit: OperationExecutor["submit"] = (id, intent) => {
    if (intent.kind === "start-access-changes") sent.push(intent.changes);
    if (lost-- > 0) return Effect.fail({ outcome: "uncertain-acceptance", message: "No answer." });
    return Effect.succeed({
      requestId: id,
      operationId: id,
      executor: "hq",
      affected: [],
      handles: [],
      acceptance: { kind: "accepted" },
      outcome: { kind: "succeeded", evidence: "HQ took it." },
    } as const);
  };
  const operations = accountOperations(store, registry, {
    ...kitExecutors,
    hq: { ...kitExecutors.hq, submit },
  });
  const evidence = {
    membership: "m1",
    status: "WAITING_AUTHORIZATION",
    from: {
      roleCode: "NO_ACCESS",
      canCreateProjects: false,
      canViewFinances: false,
      canEditFinances: false,
    },
    seen: [{ projectId: "p1", roleCode: "READ_ONLY" }],
  };
  const remove = (...people: ReadonlyArray<string>) =>
    accessChangePress(
      "example",
      people.map((userId) => ({
        kind: "remove",
        userId,
        ...evidence,
        membership: "m" + userId.slice(1),
      })),
    );

  await pressed(() => operations.press(remove("u1", "u2")));
  await pressed(() => operations.press(remove("u3")));
  await operations.press(remove("u1", "u2"));

  const first = sent[0];
  const other = sent[UNANSWERED];
  const again = sent[2 * UNANSWERED];
  expect(again).toEqual(first);
  expect(other).not.toEqual(first);
  expect(again?.[0]?.change).toEqual({ kind: "remove", userId: "u1", ...evidence });
  expect(new Set(first?.map(({ id }) => id)).size).toBe(2);
  const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
  expect(first?.every(({ id }) => uuid.test(id))).toBe(true);
});

// witness: apps/web/src/zerops/accountOperations.ts | let read = false; → let read = true;
it("CDS-LATEPUSH: Once HQ's restarts are over, a restart Zerops has not pushed is read from Zerops before anything is said of it; breaks: the vault says HQ ended its restarts before a service that did restart", async () => {
  // Every wait of the operations ends at once.
  const later = globalThis.setTimeout;
  globalThis.setTimeout = ((run: () => void) => later(run, 0)) as typeof later;
  try {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    for (const input of liveZerops({ running: [] })) store.dispatch(input);
    const web = { serviceId: "s-web", hostname: "web" };
    const answers: Array<"lost" | "restarted"> = ["lost", "restarted"];
    let released = 0;
    const operations = accountOperations(store, registry, {
      ...kitExecutors,
      zerops: {
        ...kitExecutors.zerops,
        readProcessesAfresh: async (orgId, projectId) => {
          if (answers.shift() !== "restarted") return null;
          store.dispatch({
            kind: "baseline-commit",
            scope: `zerops:${orgId}:history:${projectId}`,
            generation: 0,
            via: "zerops-read",
            members: ["n1"],
            rows: [
              {
                family: "process",
                id: "n1",
                revision: { kind: "zerops", version: 1 },
                value: {
                  id: "n1",
                  projectId,
                  serviceStackIds: [web.serviceId],
                  actionName: "stack.restart",
                  status: "FINISHED",
                  created: "2026-12-21T10:05:00Z",
                },
              },
            ],
          });
          return () => void released++;
        },
      },
    });
    const ended = operations.untilServiceRestarts(ORG, "p1", "op", [web], new Set(), false);
    expect(await ended).toEqual({ restarted: [web], failed: null, running: false });
    await new Promise((resolve) => later(resolve, 0));
    expect([answers.length, released]).toEqual([0, 1]);
  } finally {
    globalThis.setTimeout = later;
  }
});

// witness: apps/web/src/zerops/accountOperations.ts | PROCESSES_AGAIN_MS[retries++] → PROCESSES_AGAIN_MS[retries]
it("CDS-RESTARTUNKNOWN: A queued restart stops blocking the service with its outcome unknown if history stays unavailable; breaks: the service never offers Restart again", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  for (const input of liveZerops({ running: [] })) store.dispatch(input);
  const operations = accountOperations(store, registry, {
    ...kitExecutors,
    zerops: { ...kitExecutors.zerops, readProcessesAfresh: async () => null },
  });
  const web = { serviceId: "s-web", hostname: "web" };
  store.dispatch({
    kind: "operation-recorded",
    requestId: "press",
    intent: {
      kind: "start-vault-restarts",
      orgId: ORG,
      projectId: "p1",
      followed: true,
      start: {
        id: "second",
        serviceIds: [web.serviceId],
        writes: { serviceIds: [], shared: true },
        keys: ["K"],
      },
    },
    sentAt: Date.parse("2026-12-21T10:00:00Z"),
  });
  const later = globalThis.setTimeout;
  const clear = globalThis.clearTimeout;
  const waits = new Set<() => void>();
  globalThis.setTimeout = ((run: () => void) => {
    waits.add(run);
    return run;
  }) as unknown as typeof later;
  globalThis.clearTimeout = ((run: () => void) => waits.delete(run)) as unknown as typeof clear;
  try {
    let result: unknown = "waiting";
    void operations
      .untilServiceRestarts(ORG, "p1", "second", [web], new Set(), true)
      .then((read) => (result = read));
    for (let turn = 0; turn < 12; turn++) {
      const [next] = waits;
      if (next !== undefined) {
        waits.delete(next);
        next();
      }
      await Promise.resolve();
    }
    expect(result).toBe("unknown");
    expect(store.state().operations.get("press")?.dismissed).toBe(true);
  } finally {
    globalThis.clearTimeout = clear;
    globalThis.setTimeout = later;
  }
});

/** Service `web` of `p1` while HQ runs one save's restarts after another's: what the second save's wait says. */
const behindAnother = async (
  walk: (told: {
    readonly shows: (id: string | null) => void;
    readonly restart: (id: string, status: "RUNNING" | "FINISHED", minute: number) => void;
    readonly written: () => void;
    readonly ended: () => Promise<unknown>;
  }) => Promise<void>,
) => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  for (const input of liveZerops({ running: [] })) store.dispatch(input);
  const operations = accountOperations(store, registry, {
    ...kitExecutors,
    zerops: { ...kitExecutors.zerops, readProcessesAfresh: async () => () => undefined },
  });
  const rows = new Map<string, object>();
  const shows = (id: string | null) =>
    seedHqNavigation(store, ORG, {
      structure: {
        apps: [],
        ungrouped: [
          {
            projectId: "p1",
            name: "Project",
            mate: { face: "" },
            ...(id === null
              ? {}
              : { operation: { id, kind: "service_restarts", step: "watch-restart" } }),
          },
        ],
      },
    } as unknown as Parameters<typeof seedHqNavigation>[2]);
  let version = 0;
  const restart = (id: string, status: "RUNNING" | "FINISHED", minute: number) => {
    version++;
    rows.set(id, {
      family: "process",
      id,
      revision: { kind: "zerops", version },
      value: {
        id,
        projectId: "p1",
        serviceStackIds: ["s-web"],
        actionName: "stack.restart",
        status,
        created: `2026-12-21T10:0${minute}:00Z`,
        ...(status === "FINISHED" ? { finished: `2026-12-21T10:0${minute}:30Z` } : {}),
      },
    });
    store.dispatch({
      kind: "baseline-commit",
      scope: `zerops:${ORG}:history:p1`,
      generation: 0,
      via: "zerops-read",
      members: [...rows.keys()],
      rows: [...rows.values()],
    } as unknown as Parameters<typeof store.dispatch>[0]);
  };
  shows("first");
  let said: unknown = "waits";
  const another = operations.restartsWatched(ORG, "p1", new Set(["second"]));
  const written = () =>
    void operations
      .untilServiceRestarts(
        ORG,
        "p1",
        "second",
        [{ serviceId: "s-web", hostname: "web" }],
        new Set(),
        another(),
      )
      .then((read) => (said = read));
  const ended = async () => {
    for (let turn = 0; turn < 40; turn += 1) await Promise.resolve();
    return said;
  };
  await walk({ shows, restart, written, ended });
};

// witness: apps/web/src/zerops/accountOperations.ts | if (said.running || (behind && !read)) return; → if (said.running) return;
it("CDS-OWNRESTART: A save made while another save's restarts run waits for its own; breaks: its row says restarted while its service is about to restart with its value", async () => {
  await behindAnother(async ({ shows, restart, written, ended }) => {
    restart("r1", "RUNNING", 1);
    written();
    restart("r1", "FINISHED", 1);
    expect(await ended()).toBe("waits");
    shows(null);
    expect(await ended()).toBe("waits");
    shows("second");
    restart("r2", "RUNNING", 2);
    expect(await ended()).toBe("waits");
    restart("r2", "FINISHED", 2);
    shows(null);
    expect(await ended()).toMatchObject({ restarted: [{ hostname: "web" }], failed: null });
  });
});

// witness: apps/web/src/zerops/accountOperations.ts | let notMine = behind ? new Set([...before, ...restartsOver()]) : before; → let notMine = before;
it("CDS-NOTANOTHERS: Restarts HQ ended before the service are not told by the restart of the save before; breaks: a value nothing runs reads as restarted", async () => {
  await behindAnother(async ({ shows, restart, written, ended }) => {
    restart("r1", "FINISHED", 1);
    shows(null);
    written();
    expect(await ended()).toBe("waits");
    shows("second");
    shows(null);
    expect(await ended()).toMatchObject({ restarted: [], failed: { hostname: "web" } });
  });
});

// witness: apps/web/src/zerops/accountOperations.ts | let behind = startsBehind; → let behind = false;
it("CDS-WRITTENAFTER: A save whose values are written once the other save's restarts are over waits for its own all the same; breaks: Zerops writes a value only after the service's running restart, and the row reads that one as its own", async () => {
  await behindAnother(async ({ shows, restart, written, ended }) => {
    restart("r1", "FINISHED", 1);
    shows(null);
    written();
    expect(await ended()).toBe("waits");
    shows("second");
    restart("r2", "RUNNING", 2);
    restart("r2", "FINISHED", 2);
    shows(null);
    expect(await ended()).toMatchObject({ restarted: [{ hostname: "web" }], failed: null });
  });
});

// witness: packages/client-runtime/src/data/projections/serviceRestarts.ts | if (Date.parse(restart.created) > ended) break; → void ended;
it("CDS-SHOWNLATE: A save's own restart over before HQ shows the save as running is still its own; breaks: a service that restarted with the value reads as not restarted", async () => {
  await behindAnother(async ({ shows, restart, written, ended }) => {
    restart("r1", "FINISHED", 1);
    shows(null);
    written();
    restart("r2", "FINISHED", 2);
    shows("second");
    shows(null);
    expect(await ended()).toMatchObject({ restarted: [{ hostname: "web" }], failed: null });
  });
  await behindAnother(async ({ shows, restart, written, ended }) => {
    restart("r1", "RUNNING", 1);
    written();
    restart("r1", "FINISHED", 1);
    restart("r2", "RUNNING", 2);
    restart("r2", "FINISHED", 2);
    expect(await ended()).toBe("waits");
    shows("second");
    shows(null);
    expect(await ended()).toMatchObject({ restarted: [{ hostname: "web" }], failed: null });
  });
});

// witness: apps/web/src/zerops/pressAttempt.ts | `${target}:${String(deleteProject)}` → `${String(deleteProject)}`
it("CDS-STAGEREFUSED: A refused Stage removal takes a new ID without confusing two environments of one name", () => {
  const ids = new Map([
    [removalKey("a", true), "first"],
    [removalKey("b", true), "second"],
    [removalKey("a", false), "keep"],
  ]);
  expect(ids.get(removalKey("a", true))).toBe("first");
  forgetRemoval(ids, "a", true, "first", { stage: "refused", reason: "Moved" });
  expect([...ids.values()]).toEqual(["second", "keep"]);
});

const openAddress = { kind: "enable-subdomain-access", projectId: "p1", serviceId: "s1" } as const;

function addressAccount() {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const service = { id: "s1", projectId: "p1", name: "web", status: "ACTIVE" } as const;
  const live = liveZerops({ running: [], services: [{ ...service, subdomainAccess: false }] });
  for (const input of live) store.dispatch(input);
  const opened = () =>
    store.dispatch({
      kind: "rows",
      scope: `zerops:${ORG}:project-services:p1`,
      generation: 1,
      method: "push",
      via: "zerops-realtime",
      rows: [
        {
          family: "service",
          id: "s1",
          revision: { kind: "zerops", version: 2 },
          value: { ...service, subdomainAccess: true },
        },
      ],
    });
  const writes: string[] = [];
  const reports: unknown[] = [];
  const expiresAt = "2026-12-22T11:00:00Z";
  const account = { active: true, answer: "done", status: 204 };
  const api = makeHqApi({
    orgId: ORG,
    address: "https://hq.example",
    now: () => Date.parse("2026-12-22T09:00:00Z"),
    accessToken: async () => ({ token: "person", expiresAt }),
    reloadRequired: () => {},
    openSocket: () => {
      throw new Error("Unexpected socket");
    },
    fetch: async (url, init) => {
      const path = new URL(url).pathname;
      if (path === "/api/door") return Response.json({ session: "session", expiresAt });
      reports.push([init?.method, path, JSON.parse(String(init?.body))]);
      if (account.status === 0) throw new TypeError("Lost answer");
      return new Response(null, { status: account.status });
    },
  });
  const operations = accountOperations(store, registry, {
    hq: makeHqExecutor({
      apiOf: (org) => (org === ORG ? api : null),
      active: () => account.active,
    }),
    zerops: {
      ...kitExecutors.zerops,
      submit: (id, intent) => {
        writes.push(id);
        if (account.answer === "adopt") opened();
        if (account.answer === "lost" || account.answer === "adopt")
          return Effect.fail({ outcome: "uncertain-acceptance", message: "No answer." });
        const process = account.answer === "pending";
        const domain = intent.kind === "add-domain" || intent.kind === "remove-domain";
        const target = intent.kind === "remove-domain" ? intent.routingId : domain ? "p1" : "s1";
        const operationId = process ? `process-${id}` : target;
        return Effect.succeed({
          requestId: id,
          operationId,
          executor: "zerops",
          affected: [
            {
              family: process ? "process" : domain ? "publicRouting" : "service",
              id: operationId,
            },
          ],
          handles: domain ? [] : [operationId],
          acceptance: { kind: "accepted" },
          outcome:
            process || domain
              ? { kind: "pending" }
              : { kind: "succeeded", evidence: "Zerops changed the address." },
        } as const);
      },
    },
  });
  return {
    account,
    store,
    operations,
    writes,
    opened,
    pause: () =>
      store.dispatch({
        kind: "stream",
        key: `zerops:${ORG}`,
        now: 0,
        event: { kind: "demand", demanded: false },
      }),
    resume: () => {
      for (const input of live)
        if (input.kind === "stream" && input.key === `zerops:${ORG}`) store.dispatch(input);
    },
    finish: (requestId: string, status: "FINISHED" | "FAILED" = "FINISHED") =>
      store.dispatch({
        kind: "rows",
        scope: runningScope(ORG),
        generation: 1,
        method: "push",
        via: "zerops-realtime",
        rows: [
          {
            family: "process",
            id: `process-${requestId}`,
            revision: { kind: "zerops", version: 2 },
            value: {
              id: `process-${requestId}`,
              status,
              projectId: "p1",
              serviceStackIds: ["s1"],
              actionName: "stack.enableSubdomainAccess",
              created: "2026-12-22T09:00:00Z",
            },
          },
        ],
      }),
    reports: async () => {
      for (let turn = 0; turn < 40; turn += 1) await Promise.resolve();
      return reports;
    },
  };
}

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | domains: [intent.domainName] → domains: intent.keep
it("CDS-ADDRESSES: Each successful address write tells HQ once", async () => {
  const { account, store, operations, writes, pause, resume, opened, finish, reports } =
    addressAccount();
  account.answer = "pending";
  const first = await operations.submit(
    { ...openAddress, orgId: ORG },
    "00000000-0000-4000-8000-000000000001",
  );
  expect(await reports()).toEqual([]);
  pause();
  expect(await operations.untilEnd(first.requestId, ORG)).toEqual({ stage: "unobserved" });
  resume();
  finish(first.requestId);
  opened();
  account.answer = "done";
  await finishZeropsWrite(operations, ORG, openAddress);
  await operations.submit({ ...openAddress, orgId: ORG, kind: "disable-subdomain-access" });
  const domains = ["shop.example", "www.shop.example"];
  const locations = [{ path: "/", port: 3000, serviceStackId: "s1" }];
  const list = (names: string[], version: number) => {
    const scope = `zerops:${ORG}:routings` as const;
    store.dispatch({ kind: "baseline-begin", scope, generation: 0 });
    const routing = {
      family: "publicRouting" as const,
      id: "r1",
      revision: { kind: "zerops" as const, version },
      value: {
        projectId: "p1",
        isEditable: true,
        sslEnabled: true,
        domains: names.map((domainName) => ({ domainName })),
        locations,
      },
    };
    store.dispatch({
      kind: "baseline-commit",
      scope,
      generation: 0,
      via: "zerops-realtime",
      members: names.length ? ["r1"] : [],
      rows: names.length ? [routing] : [],
    });
  };
  list([], 1);
  await operations.submit({
    kind: "add-domain",
    orgId: ORG,
    projectId: "p1",
    serviceId: "s1",
    port: 3000,
    domains,
  });
  expect.soft(await reports()).toHaveLength(3);
  list(domains, 2);
  expect(await reports()).toHaveLength(4);
  for (const keep of [["www.shop.example"], []]) {
    await operations.submit({
      kind: "remove-domain",
      orgId: ORG,
      projectId: "p1",
      routingId: "r1",
      domainName: keep.length ? "shop.example" : "www.shop.example",
      keep,
      locations,
      sslEnabled: true,
    });
    expect.soft(await reports()).toHaveLength(writes.length - 1);
    list(keep, writes.length);
    expect(await reports()).toHaveLength(writes.length);
  }
  expect(new Set(writes).size).toBe(6);
  const changes = [
    { act: "address_opened", serviceId: "s1" },
    { act: "address_opened", serviceId: "s1" },
    { act: "address_closed", serviceId: "s1" },
    { act: "domain_added", domains, serviceId: "s1", port: 3000 },
    { act: "domain_removed", domains: ["shop.example"] },
    { act: "domain_removed", domains: ["www.shop.example"] },
  ];
  expect(await reports()).toEqual(
    changes.map((change, index) => [
      "POST",
      "/api/addresses/changes",
      { id: writes[index], projectId: "p1", accessToken: "person", ...change },
    ]),
  );
});

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | attempt < 2 → attempt < 1
it("CDS-ADDRESSRETRY: A lost Activity answer repeats only the report", async () => {
  const { account, operations, writes, reports } = addressAccount();
  account.status = 0;
  const { requestId } = await operations.submit({ ...openAddress, orgId: ORG });
  const report = [
    "POST",
    "/api/addresses/changes",
    {
      id: requestId,
      projectId: "p1",
      serviceId: "s1",
      act: "address_opened",
      accessToken: "person",
    },
  ];
  expect(await reports()).toEqual([report, report]);
  expect(writes).toEqual([requestId]);
  account.status = 409;
  await operations.submit({ ...openAddress, orgId: ORG });
  expect(await reports()).toHaveLength(3);
});

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | attempt < 2 && ports.active?.() !== false → attempt < 2
it("CDS-ADDRESSACCOUNT: An uncertain write and a changed account claim no address act", async () => {
  const adopted = addressAccount();
  adopted.account.answer = "adopt";
  const matched = await adopted.operations.submit({ ...openAddress, orgId: ORG });
  expect(matched.progress).toMatchObject({ stage: "done", outcome: "succeeded" });
  expect(await adopted.reports()).toEqual([]);

  const failed = addressAccount();
  failed.account.answer = "pending";
  const own = await failed.operations.submit({ ...openAddress, orgId: ORG });
  failed.opened();
  expect(failed.operations.readProgress(own.requestId)).toMatchObject({
    stage: "done",
    outcome: "succeeded",
  });
  failed.finish(own.requestId, "FAILED");
  expect(await failed.reports()).toEqual([]);

  const { account, operations, finish, reports } = addressAccount();
  account.answer = "lost";
  const lost = await operations.submit({ ...openAddress, orgId: ORG });
  expect(lost.progress.stage).toBe("uncertain");
  account.answer = "pending";
  const later = await operations.submit({ ...openAddress, orgId: ORG });
  expect(later.progress.stage).toBe("accepted");
  account.active = false;
  finish(later.requestId);
  expect(await reports()).toEqual([]);
});
