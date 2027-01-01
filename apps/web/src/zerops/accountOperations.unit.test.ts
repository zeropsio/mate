import { makeAccountStore, type OperationExecutor } from "@t3tools/client-runtime/data";
import { liveZerops, ORG, seedHqNavigation } from "@t3tools/client-runtime/data/fixtures";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";
import { kitExecutors } from "~/design/mount";
import { accessChangePress } from "~/zerops/accessChangePress";
import { forgetRemoval, removalKey } from "./pressAttempt";
import { accountOperations } from "~/zerops/accountOperations";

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
