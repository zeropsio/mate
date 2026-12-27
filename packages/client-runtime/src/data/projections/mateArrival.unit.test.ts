import { expect, it } from "vite-plus/test";
import { EnvironmentId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { AtomRegistry } from "effect/reactivity";
import {
  initialEnvironment,
  selectReachability,
  type MateLink,
} from "../../zerops/environments/index.ts";
import type { ZeropsProject } from "../../zerops/api/project.ts";
import { deriveZeropsCandidates, type ZeropsCandidate } from "../../zerops/candidates.ts";
import { liveZerops, ORG, processValue, zeropsVersion } from "../__fixtures__/account.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { recorded } from "../__fixtures__/recorded.ts";
import { hqAppFamily, hqAppsScope, hqStructureFamily } from "../families/hqNavigation.ts";
import { historyScope } from "../families/process.ts";
import { emptyAccount } from "../model.ts";
import { NOT_READ_PROCESSES } from "../reads.ts";
import { reduceAccount, type AccountInput } from "../reducer.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import {
  birthPresentation,
  birthProgressOf,
  mateBirthReadOf,
  sharedBirths,
  type SharedBirth,
} from "./birthProgress.ts";
import {
  COMING_UP_LINE,
  mateArrival,
  mateComing,
  mateComingInputOf,
  mateNoticeDecision,
  TAKING_LONGER_LINE,
} from "./mateArrival.ts";
import { projectProcesses } from "./processes.ts";

const environmentId = EnvironmentId.make("env");
const candidate = { group: "ready", service: { status: "ACTIVE" } } as const;
const emptyArrival = { birth: { kind: "none" }, firstBuild: { kind: "unread" } } as const;
function link(patch: Partial<MateLink> = {}): MateLink {
  return {
    key: "p:s",
    environmentId,
    reachability: { kind: "ready", notice: null },
    answered: true,
    failuresSinceConnect: 0,
    errorsSinceConnect: 0,
    ...patch,
  };
}
// witness: packages/client-runtime/src/data/projections/mateArrival.ts | standing?.kind === "deleted" || standing?.kind === "denied" → standing?.kind === "deleted"
it("PJ60: A project its owner says is deleted or denied stops a retained environment and the arrival", () => {
  for (const kind of ["deleted", "denied"] as const) {
    const result = mateArrival({
      ...emptyArrival,
      candidate,
      tab: { made: {} },
      cameUp: true,
      link: link(),
      recovery: { standing: { kind }, status: undefined, process: undefined },
    });
    expect(result).toMatchObject({
      coming: undefined,
      arrival: undefined,
      page: {
        kind: "unreachable",
        reachability: {
          kind: "gone",
          because: kind === "deleted" ? "direct-not-found" : "direct-forbidden",
        },
      },
    });
  }
});

// witness: packages/client-runtime/src/data/projections/mateArrival.ts | if (!input.cameUp) return undefined; → if (input.cameUp) return undefined;
it("PJ66: A browser socket loss keeps a ready container out of renewed creation and restart", () => {
  const machine = {
    ...initialEnvironment({ record: environmentId }),
    presence: { kind: "present", origin: "https://mate.test" } as const,
    container: { level: "ready" } as const,
    credential: {
      kind: "held",
      environmentId,
      installed: true,
      staleBlock: false,
      rereading: null,
    } as const,
    linkLostAt: { wall: 100, mono: 100 },
  };
  const reachability = selectReachability(machine, environmentId);
  const result = mateArrival({
    ...emptyArrival,
    candidate,
    link: link({ reachability }),
    cameUp: false,
  });
  expect(result.coming).toBeUndefined();
  expect(result.arrival).toBeUndefined();
  expect(
    mateNoticeDecision({ reachability, mateName: "Vera", conversationShown: true, nowMs: 101 }),
  ).toMatchObject({ phase: "reachability", actions: ["open-in-zerops"], recoveringRestart: false });
});

// witness: packages/client-runtime/src/data/projections/mateArrival.ts | const failing = context.failuresSinceConnect > ARRIVAL_FAILURES_HELD; → const failing = false;
it("PJ87: An arrival holds its board through its link's first three failures and then lets the link's words speak; breaks: a new Mate warming up reads as not answering, or one that never answers keeps saying it is coming.", () => {
  const boardAfter = (failuresSinceConnect: number) =>
    mateArrival({
      ...emptyArrival,
      candidate,
      cameUp: true,
      link: link({
        environmentId: undefined,
        answered: false,
        reachability: { kind: "connecting", waitingOn: "exchange" },
        failuresSinceConnect,
      }),
    }).arrival;
  expect(boardAfter(3)).toMatchObject({ kind: "coming" });
  expect(boardAfter(4)).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/mateArrival.ts | return !reachability.overdue; → return false;
it("PJ88: A Mate whose computer is up and has not answered stays coming until its wait is past its cap; breaks: the seconds in which a new Mate is installed and starts read as a Mate that isn't answering.", () => {
  const coming = (overdue: boolean) =>
    mateArrival({
      ...emptyArrival,
      candidate,
      tab: { made: {} },
      link: link({
        environmentId: undefined,
        answered: false,
        reachability: { kind: "not-answering", overdue },
      }),
    }).coming;
  expect(coming(false)).toMatchObject({ kind: "coming" });
  expect(coming(true)).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/mateArrival.ts | (page.reachability?.kind === "address-unreachable" || → (false ||
it("PJ184: A new Mate's first unreachable address holds its arrival during address catch-up. Past catch-up or after it has answered, the address failure speaks; breaks: creation asks for a public-access repair before routing settles", () => {
  const reachability = { kind: "address-unreachable" } as const;
  const after = (nowMs: number, patch: Partial<MateLink> = {}) =>
    mateArrival({
      ...emptyArrival,
      candidate,
      tab: { made: { startedAt: 0 } },
      cameUp: true,
      nowMs,
      link: link({ environmentId: undefined, answered: false, reachability, ...patch }),
    });
  expect(after(5_000).arrival).toMatchObject({ kind: "coming" });
  expect(after(6 * 60_000).arrival).toBeUndefined();
  expect(after(5_001, { answered: true }).arrival).toBeUndefined();
  expect(after(5_001, link()).page).toEqual({ kind: "up" });
  expect(
    mateNoticeDecision({
      reachability,
      mateName: "Vera",
      conversationShown: false,
      nowMs: 6 * 60_000,
    }).actions,
  ).toContain("open-in-zerops");
});

// witness: packages/client-runtime/src/data/projections/mateArrival.ts | (reachability?.kind === "refused-role" || → (false ||
it("PJ121: A viewer refused a Mate, or one who may not operate its project while it is not up for another reason than a stop, is told of their access and offered only Go to projects, whatever its container's state, and only one who may operate a stopped Mate is told to start it; breaks: a Read only viewer of a stopped Mate is told to Start it and offered Try again", () => {
  const stopped = {
    standing: { kind: "unknown" },
    status: "STOPPED",
    process: undefined,
    stop: "stopped",
  } as const;
  const down = { kind: "container", container: { level: "inactive", status: "STOPPED" } } as const;
  const on = { recovery: stopped, mateName: "Ada", conversationShown: false, nowMs: 0 };
  const access = { phase: "access", recovery: null, actions: ["go-to-projects"] };
  expect(mateNoticeDecision({ ...on, reachability: { kind: "refused-role" } })).toMatchObject(
    access,
  );
  expect(
    mateNoticeDecision({ ...on, reachability: { kind: "refused-role" }, operates: true }),
  ).toMatchObject(access);
  expect(
    mateNoticeDecision({
      ...on,
      recovery: { ...stopped, stop: undefined },
      reachability: down,
      operates: false,
    }),
  ).toMatchObject(access);
  expect(mateNoticeDecision({ ...on, reachability: down, operates: true })).toMatchObject({
    phase: "recovery",
    actions: ["start"],
  });
});

// witness: packages/client-runtime/src/data/projections/mateArrival.ts |     !stoppedOnly && →     true &&
it("PJ-STOPPEDREAD: A stopped Mate is said stopped to a viewer who may not operate its project, with Go to projects and no Start, never that it isn't available with their access; breaks: a colleague opening a stopped Mate is told their access is why it does not open", () => {
  const stopped = {
    standing: { kind: "unknown" },
    status: "STOPPED",
    process: undefined,
    stop: "stopped",
  } as const;
  const down = { kind: "container", container: { level: "inactive", status: "STOPPED" } } as const;
  expect(
    mateNoticeDecision({
      recovery: stopped,
      mateName: "Lark",
      conversationShown: false,
      nowMs: 0,
      reachability: down,
      operates: false,
    }),
  ).toMatchObject({
    phase: "recovery",
    recovery: { headline: "Lark is stopped.", secondary: "" },
    actions: ["go-to-projects"],
  });
});

// witness: packages/client-runtime/src/data/projections/mateArrival.ts | if (candidate?.missingContainer === true) return { kind: "no-container" }; → if (candidate?.missingContainer === true) return { kind: "reaching", reachability };
it("PJ139: A Mate whose project holds no container reads as having none while no birth or press brings one, whatever status Zerops gives the project, and as coming only while one does; breaks: a Mate nothing is setting up says it is coming up and its Set up Mate is never offered", () => {
  for (const status of ["NEW", "CREATING", "ACTIVE"]) {
    const project = { id: "p", name: "Quinn", status } as unknown as ZeropsProject;
    const [listed] = deriveZeropsCandidates(project, [], new Map());
    const nothing = mateArrival({ ...emptyArrival, candidate: listed, nowMs: 1 });
    expect([status, nothing.coming, nothing.page?.kind]).toEqual([
      status,
      undefined,
      "no-container",
    ]);
    const pressed = mateArrival({
      ...emptyArrival,
      candidate: listed,
      nowMs: 1,
      tab: { press: {} },
    });
    expect([status, pressed.page?.kind]).toEqual([status, "coming"]);
  }
});

// witness: packages/client-runtime/src/data/projections/mateArrival.ts | const listedOnly = input.listedOnly === true && !bringing; → const listedOnly = input.listedOnly === true;
it("PJ183: A Mate HQ's open birth brings reads as coming from HQ's steps until its project lists its container, whatever the listing or the person's entry says meanwhile, and is refused or has no container only once nothing brings it; breaks: a Mate being added says it isn't available with the person's access, or has no computer yet, and then takes it back", () => {
  const birth = (progress: SharedBirth["progress"]): SharedBirth => ({
    id: "b",
    appId: "a",
    appName: "Orchard",
    face: "",
    projectId: "p",
    importProcessId: null,
    intent: undefined,
    startedAt: 1,
    progress,
    state: "running",
    offers: [],
    deletes: null,
  });
  const hq = { phase: "project-created", next: { kind: "wait", for: "hq" }, reason: null } as const;
  const noService = {
    phase: "import-accepted",
    next: { kind: "wait", for: "service" },
    reason: null,
  } as const;
  const failedImport = {
    phase: "import-accepted",
    next: { kind: "blocked" },
    reason: "Import failed.",
  } as const;
  const noContainer = { group: "unavailable", missingContainer: true } as const;
  // The birth's facts in the order they arrive, then the same facts with nothing bringing it.
  const rows = [
    [hq, undefined, true, "coming"],
    [hq, noContainer, true, "coming"],
    [hq, noContainer, false, "coming"],
    [noService, noContainer, false, "coming"],
    [failedImport, noContainer, false, "no-container"],
    [undefined, noContainer, false, "no-container"],
    [undefined, noContainer, true, "unreachable"],
  ] as const;
  for (const [progress, candidate, listedOnly, page] of rows) {
    const read = mateArrival({
      ...emptyArrival,
      birth: progress === undefined ? { kind: "none" } : { kind: "open", birth: birth(progress) },
      candidate,
      listedOnly,
      nowMs: 1,
      cameUp: true,
    });
    expect([progress?.next, candidate, listedOnly, read.page?.kind]).toEqual([
      progress?.next,
      candidate,
      listedOnly,
      page,
    ]);
  }
});

const service = {
  id: "s1",
  name: "zcp",
  status: "READY_TO_DEPLOY" as const,
  created: "2026-11-27T10:00:00Z",
  activeAppVersion: null,
};
const pastGrace = Date.parse("2026-11-27T10:06:00Z");
const waitingForBuild = (id: string): ZeropsCandidate => ({
  key: `${id}:${service.id}`,
  group: "provisioning",
  project: { id, name: "Quinn", status: "ACTIVE" },
  service,
});

function historyInputs(
  values: ReadonlyArray<ReturnType<typeof processValue>>,
  /** Listed rows this build cannot read, each by its id, or null where that is unreadable too. */
  damaged: ReadonlyArray<string | null> = [],
  projectId = "p1",
): AccountInput[] {
  const scope = historyScope(ORG, projectId);
  return [
    { kind: "stream", key: scope, now: 0, event: { kind: "demand", demanded: true } },
    { kind: "stream", key: scope, now: 0, event: { kind: "attempt" } },
    { kind: "stream", key: scope, now: 0, event: { kind: "handshake" } },
    { kind: "baseline-begin", scope, generation: 1 },
    {
      kind: "baseline-commit",
      scope,
      generation: 1,
      via: "zerops-read",
      members: [...values.map(({ id }) => id), ...damaged.filter((id) => id !== null)],
      partial: damaged.length > 0,
      rows: values.map((value) => ({
        family: "process",
        id: value.id,
        value,
        revision: zeropsVersion(1),
      })),
    },
    { kind: "stream", key: scope, now: 0, event: { kind: "baseline-committed" } },
  ];
}

function historyOf(inputs: AccountInput[], projectId = "p1") {
  const state = inputs.reduce(
    (current, input) => reduceAccount(current, input).state,
    emptyAccount,
  );
  return projectProcesses.derive(readsOfState(state), { orgId: ORG, projectId });
}

const arrivalWith = (inputs: AccountInput[]) =>
  mateComingInputOf(
    { birth: { kind: "none" }, processRead: historyOf(inputs), nowMs: pastGrace },
    waitingForBuild("p1"),
  );

const build = processValue({
  id: "build",
  projectId: "p1",
  created: service.created,
  actionName: "stack.build",
  serviceStackIds: [service.id],
});

// witness: packages/client-runtime/src/data/projections/firstBuild.ts | wholeSince <= Date.parse(created ?? "") → true
it("PJ-BUILDPAGE: A full history page rules a first build out only when it reaches back before the service; breaks: other writes hide a build and Remove is offered, or a long page never offers it", () => {
  const page = (oldestMs: number) =>
    Array.from({ length: 100 }, (_, index) =>
      processValue({
        id: `write-${index}`,
        projectId: "p1",
        actionName: "stack.updateProjectEnvs",
        status: "FINISHED",
        created: DateTime.formatIso(DateTime.makeUnsafe(oldestMs + index * 1_000)),
      }),
    );
  const madeAt = Date.parse(service.created);
  const said = (oldestMs: number) => mateComing(arrivalWith(historyInputs(page(oldestMs))))?.kind;
  expect(said(madeAt + 1_000)).toBe("coming");
  expect(said(madeAt - 1_000)).toBe("failed");
});

// witness: packages/client-runtime/src/data/projections/firstBuild.ts | new Set(["PENDING", "RUNNING"]) → new Set(["PENDING"])
it("PJ-BUILDRUNNING: A running build counts whether it arrives before or after a history that missed it", () => {
  const page = historyInputs([]);
  const running = liveZerops({ running: [build] });
  for (const inputs of [
    [...page, ...running],
    [...running, ...page],
  ]) {
    expect(arrivalWith(inputs).firstBuild.kind).toBe("running");
  }
});

// witness: packages/client-runtime/src/data/projections/processes.ts | page.coverage !== "complete" → page.coverage === "unknown"
it("PJ-BUILDGAP: A history with an unreadable process cannot rule out a first build", () => {
  for (const id of ["build", null])
    expect(mateComing(arrivalWith(historyInputs([], [id])))?.kind).toBe("coming");
});

// witness: packages/client-runtime/src/data/projections/processes.ts | page.excluded.length > 0 → page.excluded.length > 1
it("PJ-BUILDGONE: If Zerops no longer has a listed process, its disappearance cannot rule out a first build", () => {
  const read = arrivalWith([
    ...historyInputs([build]),
    {
      kind: "proven-deletion",
      family: "process",
      id: build.id,
      evidence: "GET /process/build 404",
    },
  ]);
  expect(mateComing(read)?.kind).toBe("coming");
});

// witness: packages/client-runtime/src/data/projections/birthProgress.ts | evidence.processes && { processes: evidence.processes, wholeSince: null } → undefined
it("PJ-BIRTHBUILD: An open birth reports a failed build of its service even before the project history answers", () => {
  const acceptedAt = service.created;
  expect(
    birthProgressOf({
      birth: {
        projectId: "p1",
        operation: { kind: "birth", phase: "import_accepted", acceptedAt, at: acceptedAt },
      },
      service,
      processes: [{ ...build, status: "FAILED", failReason: "No capacity." }],
    }).reason,
  ).toBe("No capacity.");
});

// witness: packages/client-runtime/src/data/projections/mateArrival.ts | firstBuild.kind === "none" && → firstBuild.kind !== "running" &&
it("PJ190: A Mate reads as failed with Remove only when HQ's births and its build's process were both read; an unread one reads as coming; breaks: Remove is offered for a Mate that is being built", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  try {
    const delivery = recorded("scope-reset", "mate-hq/navigation.birth.waiting-token-expired");
    const bound = delivery.values.flatMap(({ key, value }) => {
      if (!key.startsWith("structure:")) return [];
      const appId = key.slice("structure:".length);
      const birth = hqStructureFamily
        .hq!.decode(value, appId)
        ?.births?.find((birth) => birth.projectId != null);
      return birth === undefined ? [] : [{ appId, birth }];
    })[0];
    if (bound === undefined) throw new Error("Missing bound HQ birth");
    const { appId, birth } = bound;
    const appEntry = delivery.values.find(({ key }) => key === `app:${appId}`);
    const app = appEntry && hqAppFamily.hq!.decode(appEntry.value, appId);
    if (app?.name === undefined || birth.projectId == null)
      throw new Error("Missing bound HQ birth");
    const listedApp = { id: appId, name: app.name, projects: [] };
    const projectId = birth.projectId;
    const listed = waitingForBuild(projectId);
    const birthKey = { orgId: ORG, personId: "reader" };
    const birthProjection = store.data.project(sharedBirths, birthKey);
    const birthReading = () => mateBirthReadOf(registry.get(birthProjection), projectId);

    liveZerops({ running: [], projects: [listed.project] }).forEach(store.dispatch);
    const key = { orgId: ORG, projectId };
    const process = processValue({ id: "build-1", projectId, serviceStackIds: [service.id] });
    const history = (...rows: ReadonlyArray<typeof process>) =>
      historyOf(historyInputs(rows, [], projectId), projectId);
    const failed = history({ ...process, status: "FAILED", failReason: "No capacity." });
    const tested = (processRead: Parameters<typeof mateComingInputOf>[0]["processRead"]) =>
      mateComing(
        mateComingInputOf({ birth: birthReading(), processRead, nowMs: pastGrace }, listed),
      );
    const longer = { kind: "coming", line: TAKING_LONGER_LINE, step: "late" };
    expect(tested(failed)).toEqual(longer);

    seedHqNavigation(store, ORG, {
      structure: {
        apps: [{ ...listedApp, births: [birth] }],
        ungrouped: [],
      },
    });
    const found = birthReading();
    if (found.kind !== "open") throw new Error("HQ did not deliver the recorded birth");
    expect(tested(failed)).toMatchObject({
      kind: "coming",
      line: birthPresentation(found.birth).row,
      birth: { attention: true },
    });
    expect(birthPresentation(found.birth).actions).toContain("continue-operation");

    seedHqNavigation(store, ORG, {
      structure: {
        apps: [{ ...listedApp, births: [] }],
        ungrouped: [],
      },
    });
    expect(birthReading()).toEqual({ kind: "none" });
    expect(tested(failed)).toMatchObject({
      kind: "failed",
      verb: "remove",
      details: "No capacity.",
    });
    const processRead = registry.get(store.data.project(projectProcesses, key));
    const histories = [
      [processRead, longer],
      [{ ...NOT_READ_PROCESSES, history: "failed" }, longer],
      [history(process), longer],
      [history({ ...process, status: "FINISHED" }), longer],
      [history(), { kind: "failed", verb: "remove" }],
    ] as const;
    for (const [history, expected] of histories) expect(tested(history)).toMatchObject(expected);

    store.dispatch({
      kind: "stream",
      key: hqAppsScope(ORG),
      now: 0,
      event: {
        kind: "fault",
        fault: { outcome: "authoritative-denial", message: "HQ refused" },
        jitter: 0,
      },
    });
    expect(tested(failed)).toEqual(longer);
  } finally {
    store.close();
    registry.dispose();
  }
});

// witness: packages/client-runtime/src/data/projections/mateArrival.ts |     tab, →     tab: tab?.made === undefined ? undefined : { made: tab.made },
it("PJ191: The menu, the Mate's page and the projects page read one answer for one Mate; breaks: a row says coming where its page says failed", () => {
  const listed = waitingForBuild("p1");
  const reads = {
    birth: { kind: "none" },
    processRead: historyOf(historyInputs([])),
    nowMs: pastGrace,
  } as const;
  const shared = mateComingInputOf(reads, listed);
  const rows = mateComing(shared);
  expect(rows).toMatchObject({ kind: "failed", verb: "remove" });
  expect(mateArrival(shared).page).toEqual({ kind: "coming", coming: rows });

  const startedAt = pastGrace - 1_000;
  const pressed = mateComingInputOf(reads, listed, { press: { startedAt } });
  const coming = { kind: "coming", line: COMING_UP_LINE, since: startedAt };
  expect(mateArrival(pressed)).toMatchObject({ coming, page: { kind: "coming", coming } });

  const { activeAppVersion: _active, ...unreadDeployment } = service;
  const { created: _created, ...unreadAge } = service;
  for (const uncertain of [unreadDeployment, unreadAge]) {
    expect(mateComing(mateComingInputOf(reads, { ...listed, service: uncertain }))).toMatchObject({
      kind: "coming",
    });
  }
});

// witness: packages/client-runtime/src/data/projections/mateArrival.ts | if (input.noContainer !== true && (input.linked || candidate?.group === "connected")) → if (input.linked || candidate?.group === "connected")
it("PJ-COMPUTERGONE: A Mate HQ reads with no computer has a conversation that says so, though this browser still holds its link and the listing has not caught up, and says it is coming once a birth brings one; breaks: the conversation of a Mate whose zcp service was deleted waits for it to answer, or offers nothing to set it up (Karel 12-21)", () => {
  const listed = { group: "connected" } as const;
  const link = { environmentId: "env-1" } as never;
  const gone = mateArrival({
    ...emptyArrival,
    candidate: listed,
    link,
    noContainer: true,
    nowMs: 1,
  });
  expect(gone.page?.kind).toBe("no-container");
  const still = mateArrival({ ...emptyArrival, candidate: listed, link, nowMs: 1 });
  expect(still.page?.kind).not.toBe("no-container");
  const coming = mateArrival({
    ...emptyArrival,
    candidate: { group: "unavailable" },
    noContainer: true,
    nowMs: 1,
    tab: { press: {} },
  });
  expect(coming.page?.kind).toBe("coming");
});
