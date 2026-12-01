import { expect, it } from "vite-plus/test";
import { EnvironmentId } from "@t3tools/contracts";
import {
  initialEnvironment,
  selectReachability,
  type MateLink,
} from "../../zerops/environments/index.ts";
import type { ZeropsProject } from "../../zerops/api/project.ts";
import { deriveZeropsCandidates } from "../../zerops/candidates.ts";
import { birthPress, type SharedBirth } from "./birthProgress.ts";
import { mateArrival, mateNoticeDecision } from "./mateArrival.ts";
const environmentId = EnvironmentId.make("env");
const candidate = { group: "ready", service: { status: "ACTIVE" } } as const;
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
      press: undefined,
      candidate,
      created: true,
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
    press: undefined,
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
      press: undefined,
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
      press: undefined,
      candidate,
      created: true,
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
      candidate,
      created: true,
      cameUp: true,
      madeAt: 0,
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
it("PJ121: A viewer refused a Mate, or one who may not operate its project while it is not up, is told of their access and offered only Go to projects, whatever its container's state, and only one who may operate a stopped Mate is told to start it; breaks: a Read only viewer of a stopped Mate is told to Start it and offered Try again", () => {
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
  expect(mateNoticeDecision({ ...on, reachability: down, operates: false })).toMatchObject(access);
  expect(mateNoticeDecision({ ...on, reachability: down, operates: true })).toMatchObject({
    phase: "recovery",
    actions: ["start"],
  });
});

// witness: packages/client-runtime/src/data/projections/mateArrival.ts | if (candidate?.missingContainer === true) return { kind: "no-container" }; → if (candidate?.missingContainer === true) return { kind: "reaching", reachability };
it("PJ139: A Mate whose project holds no container reads as having none while no birth or press brings one, whatever status Zerops gives the project, and as coming only while one does; breaks: a Mate nothing is setting up says it is coming up and its Set up Mate is never offered", () => {
  for (const status of ["NEW", "CREATING", "ACTIVE"]) {
    const project = { id: "p", name: "Quinn", status } as unknown as ZeropsProject;
    const [listed] = deriveZeropsCandidates(project, [], new Map());
    const nothing = mateArrival({ candidate: listed, nowMs: 1 });
    expect([status, nothing.coming, nothing.page?.kind]).toEqual([
      status,
      undefined,
      "no-container",
    ]);
    const pressed = mateArrival({ candidate: listed, nowMs: 1, press: { container: true } });
    expect([status, pressed.page?.kind]).toEqual([status, "coming"]);
  }
});

// witness: packages/client-runtime/src/data/projections/mateArrival.ts | return { kind: "failed", line: "Nothing is deployed yet.", verb: "remove" }; → return { kind: "failed", line: "Nothing is deployed yet.", verb: "try-again" };
it("PJ165: A Mate container left with no deployment past its first build's grace has failed and offers only its removal, never a deploy from the browser; breaks: the browser restarts a birth HQ owns", () => {
  const noDeployment = {
    group: "unavailable",
    service: { status: "READY_TO_DEPLOY", created: "2026-11-27T00:00:00Z", activeAppVersion: null },
  } as const;
  expect(
    mateArrival({ candidate: noDeployment, nowMs: Date.parse("2026-11-27T12:00:00Z") }).coming,
  ).toEqual({ kind: "failed", line: "Nothing is deployed yet.", verb: "remove" });
});

// witness: packages/client-runtime/src/data/projections/mateArrival.ts | const listedOnly = input.listedOnly === true && input.press === undefined; → const listedOnly = input.listedOnly === true;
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
      press: progress === undefined ? undefined : birthPress(birth(progress)),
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
