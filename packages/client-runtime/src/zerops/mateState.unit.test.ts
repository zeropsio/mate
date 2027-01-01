import type { HqOfferState } from "@t3tools/shared/hqOffers";
import type { ZeropsOrgRole } from "@t3tools/shared/zeropsRoles";
import type { MateVisibility } from "./mateAccess.ts";
import { expect, it } from "vite-plus/test";

import type { ZeropsCandidate } from "./candidates.ts";
import type { ContainerLevel } from "./environments/containerMachine.ts";
import {
  matePress,
  mateStartOwner,
  mateState,
  type MateFacts,
  type MateViewerFacts,
} from "../data/projections/mate/mateState.ts";

const ALLOWED: HqOfferState = { kind: "allowed" };
const REFUSED: HqOfferState = { kind: "refused", reason: "not yours" };
const UNSAID: HqOfferState = { kind: "unknown" };

/** A running Mate in an active project, placed by HQ in an application. */
const RUNNING: ZeropsCandidate = {
  key: "p-rye:s-zcp",
  group: "connected",
  project: {
    id: "p-rye",
    name: "bakery-rye",
    status: "ACTIVE",
    hq: { appId: "app-bakery", appName: "Bakery", kind: "mate", mate: {} },
  },
  service: { id: "s-zcp", name: "zcp", status: "ACTIVE" },
};

/** The project's OWNER, whom HQ offers the record and leaving its application. */
const OWNER: MateViewerFacts = {
  role: "OWNER",
  visibility: "open",
  offers: { held: true, edit: ALLOWED, detach: ALLOWED, setUp: ALLOWED },
  handsOver: true,
};

const facts = (over: Partial<MateFacts> = {}): MateFacts => ({
  candidate: RUNNING,
  link: null,
  level: { level: "ready", overdue: false },
  coming: undefined,
  deletionGoing: false,
  placementKnown: true,
  taken: ["restart", "stop"],
  viewer: OWNER,
  ...over,
});

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | assign: viewer?.handsOver === true && candidate.project.hq?.mate?.automated !== true, → assign: viewer?.handsOver === true,
it("ZV513: An automated Mate offers no hand over; breaks: an organization admin is invited to give an automated Mate to a person", () => {
  const rows = [
    { automated: false, handsOver: true, offered: true },
    { automated: true, handsOver: true, offered: false },
    { automated: false, handsOver: false, offered: false },
  ];
  for (const { automated, handsOver, offered } of rows) {
    const candidate: ZeropsCandidate = {
      ...RUNNING,
      project: {
        ...RUNNING.project,
        hq: { appId: "app-bakery", appName: "Bakery", kind: "mate", mate: { automated } },
      },
    };
    expect(mateState(facts({ candidate, viewer: { ...OWNER, handsOver } })).verbs.assign).toBe(
      offered,
    );
  }
});

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | return going || PROJECT_GOING_STATUSES.has(status); → return PROJECT_GOING_STATUSES.has(status);
it("ZV155: A Mate whose deletion HQ runs is not offered Delete again while the listing still holds it; breaks: a second Delete pressed on a Mate whose first one is under way", () => {
  expect(mateState(facts()).verbs.delete).toBe(true);
  const asked = mateState(facts({ deletionGoing: true }));
  expect(asked.deleting).toBe(true);
  expect(asked.verbs.delete).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | arrival === "none"; → false;
it("ZV157: A Mate the platform is deleting, or one HQ's current placement does not hold while no birth or press brings it up, is read so and offers no verb at all: the first has no menu, the second's only leads to its project in Zerops; breaks: a Mate whose row reads Deleting… or Not in this HQ still offers Restart and Delete in its menu", () => {
  const { hq: _placed, ...unplacedProject } = RUNNING.project;
  const unplaced: ZeropsCandidate = { ...RUNNING, project: unplacedProject };
  const rows: ReadonlyArray<
    readonly [
      Partial<MateFacts>,
      { deleting: boolean; outsideHq: boolean; menu: "none" | "outside" | "verbs" },
    ]
  > = [
    [{}, { deleting: false, outsideHq: false, menu: "verbs" }],
    ...(["DELETING"] as const).map(
      (status) =>
        [
          { candidate: { ...RUNNING, project: { ...RUNNING.project, status } } },
          { deleting: true, outsideHq: false, menu: "none" },
        ] as const,
    ),
    [{ candidate: unplaced }, { deleting: false, outsideHq: true, menu: "outside" }],
    [
      { candidate: { ...unplaced, project: { ...unplaced.project, status: "DELETING" } } },
      { deleting: true, outsideHq: true, menu: "none" },
    ],
    // HQ's placement not current yet: nothing says it is outside.
    [
      { candidate: unplaced, placementKnown: false },
      { deleting: false, outsideHq: false, menu: "verbs" },
    ],
    [
      { candidate: unplaced, coming: { kind: "failed" } },
      { deleting: false, outsideHq: false, menu: "verbs" },
    ],
  ];
  for (const [over, expected] of rows) {
    const state = mateState(facts(over));
    expect({ deleting: state.deleting, outsideHq: state.outsideHq, menu: state.menu }).toEqual(
      expected,
    );
    if (state.menu !== "verbs") {
      expect(Object.values(state.verbs).every((verb) => verb === false || verb === "no")).toBe(
        true,
      );
    }
  }
});

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | const remove = edits === "offered"; → const remove = edits === "offered" && candidate.creationFailed === undefined;
it("ZV158: Delete, Change face, Move and its merged app's presses are offered only where HQ offers the viewer the Mate's record (edit_mate_record), drawn held while HQ has not said, and Leave as HQ offers its detach; Rename only to its project's OWNER or ADMIN, Hand over only to an organization owner or admin; breaks: a project admin HQ refuses the record is offered Delete", () => {
  const roles: Readonly<Record<ZeropsOrgRole, boolean>> = {
    OWNER: true,
    ADMIN: true,
    BASIC_USER: false,
    READ_ONLY: false,
    NO_ACCESS: false,
  };
  const edits: ReadonlyArray<readonly [HqOfferState, "offered" | "held" | "no", boolean]> = [
    [ALLOWED, "offered", true],
    [UNSAID, "held", false],
    [REFUSED, "no", false],
  ];
  for (const [role, renames] of Object.entries(roles) as ReadonlyArray<[ZeropsOrgRole, boolean]>) {
    for (const [edit, hqVerb, deletes] of edits) {
      for (const [detach, leave] of edits) {
        for (const handsOver of [true, false]) {
          const { verbs } = mateState(
            facts({
              viewer: {
                ...OWNER,
                role,
                offers: { held: true, edit, detach, setUp: ALLOWED },
                handsOver,
              },
            }),
          );
          expect(verbs).toMatchObject({
            delete: deletes,
            face: hqVerb,
            stage: hqVerb,
            move: hqVerb,
            leave,
            rename: renames,
            assign: handsOver,
          });
        }
      }
    }
  }
  // HQ holds no record of it, or has not said at all: none of its record's verbs.
  for (const offers of [{ held: false, createRecord: ALLOWED } as const, undefined]) {
    expect(mateState(facts({ viewer: { ...OWNER, offers } })).verbs).toMatchObject({
      delete: false,
      face: "no",
      stage: "no",
      move: "no",
      leave: "no",
    });
  }
  // A Mate in no application has nothing to leave.
  const ungrouped = {
    ...RUNNING,
    project: {
      ...RUNNING.project,
      hq: { appId: null, appName: null, kind: "mate" as const, mate: {} },
    },
  };
  expect(mateState(facts({ candidate: ungrouped })).verbs.leave).toBe("no");
  // A project the platform failed to create uses the same HQ Delete offer as its row's Remove.
  const { service: _service, ...withoutService } = RUNNING;
  const failed = {
    ...withoutService,
    group: "unavailable" as const,
    creationFailed: { message: "" },
  };
  for (const [edit, , deletes] of edits) {
    expect(
      mateState(
        facts({
          candidate: failed,
          coming: { kind: "failed" },
          viewer: { ...OWNER, offers: { held: true, edit, detach: ALLOWED, setUp: ALLOWED } },
        }),
      ).verbs.delete,
    ).toBe(deletes);
  }
  for (const offers of [{ held: false, createRecord: ALLOWED } as const, undefined]) {
    expect(
      mateState(
        facts({ candidate: failed, coming: { kind: "failed" }, viewer: { ...OWNER, offers } }),
      ).verbs.delete,
    ).toBe(false);
  }
});

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | : mayWork && viewer.visibility === "open"); → : mayWork);
it("ZV159: Start, Stop and Restart are offered only to a viewer who may operate the Mate, never to one who may only see it or whose role only reads its project, nor to a viewer the surface does not know; breaks: a Read-only viewer's menu or Mate page offers Restart", () => {
  const roles: Readonly<Record<ZeropsOrgRole, boolean>> = {
    OWNER: true,
    ADMIN: true,
    BASIC_USER: true,
    READ_ONLY: false,
    NO_ACCESS: false,
  };
  const visibilities: ReadonlyArray<readonly [MateVisibility | undefined, boolean]> = [
    ["open", true],
    ["listed", false],
  ];
  const stopped: ZeropsCandidate = {
    ...RUNNING,
    group: "unavailable",
    service: { id: "s-zcp", name: "zcp", status: "STOPPED" },
  };
  for (const [role, roleOperates] of Object.entries(roles) as ReadonlyArray<
    [ZeropsOrgRole, boolean]
  >) {
    for (const [visibility, seen] of visibilities) {
      const viewer = { ...OWNER, role, visibility };
      const operates = roleOperates && seen;
      expect(mateState(facts({ viewer })).verbs.restart).toBe(operates);
      expect(mateState(facts({ viewer })).verbs.stop).toBe(operates);
      expect(mateState(facts({ viewer, candidate: stopped })).verbs.start).toBe(operates);
    }
  }
  expect(mateState(facts({ viewer: null })).verbs).toMatchObject({
    start: false,
    stop: false,
    restart: false,
    delete: false,
    access: false,
  });
});

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | if (candidate.project.hq === undefined || hqAway == null) return undefined; → return undefined;
it("ZV-HELDVERBS: A Mate HQ restarts, stops, starts or renames, or whose HQ is away, keeps its Restart and Stop drawn, the outage holding them with its reason but for the Restart of a running computer no verb of HQ's is open on, and a project outside HQ holds none; breaks: a second window restarts a Mate mid-restart, or a hanging Mate cannot be restarted while HQ is down", () => {
  const at = "2026-12-31T10:00:00Z";
  const failure = { step: "restart", code: "stopped", at, origin: "hq" };
  const under = (kind: string, more: object = {}): ZeropsCandidate => ({
    ...RUNNING,
    project: {
      ...RUNNING.project,
      hq: {
        ...RUNNING.project.hq!,
        operation: { id: "o", kind, phase: "running", at, acceptedAt: at, ...more },
      },
    },
  });
  const kinds = ["mate_restart", "mate_stop", "mate_start", "mate_rename"];
  for (const kind of kinds) {
    const state = mateState(facts({ candidate: under(kind), hqAway: "HQ is away." }));
    expect([kind, state.held, state.verbs.restart, state.verbs.stop]).toEqual([
      kind,
      { why: "HQ is away." },
      true,
      true,
    ]);
    const failed = facts({ candidate: under(kind, { failure }), hqAway: "HQ is away." });
    expect(mateState(failed).held).toEqual({ why: "HQ is away.", restarts: true });
  }
  // Zerops reads the computer down in the middle of HQ's own restart or stop.
  for (const [kind, status] of [
    ["mate_restart", "RESTARTING"],
    ["mate_restart", "STOPPED"],
    ["mate_stop", "STOPPING"],
  ] as const) {
    const candidate = { ...under(kind), service: { ...RUNNING.service!, status } };
    const down = facts({ candidate, taken: [], level: { level: "restarting", overdue: false } });
    expect([kind, status, mateState(down)]).toMatchObject([
      kind,
      status,
      { verbs: { start: false, restart: true, stop: true } },
    ]);
  }
  const stopped = { ...under("mate_stop"), service: { ...RUNNING.service!, status: "STOPPED" } };
  expect(mateState(facts({ candidate: stopped as ZeropsCandidate, taken: [] }))).toMatchObject({
    verbs: { restart: false, stop: false },
  });
  // Zerops holds the computer and restarts one that runs; a failed one needs HQ's stop and start.
  expect(mateState(facts({ hqAway: "HQ is away." }))).toMatchObject({
    held: { why: "HQ is away.", restarts: true },
    verbs: { restart: true, stop: true },
  });
  const failed = { ...RUNNING, service: { ...RUNNING.service!, status: "ACTION_FAILED" } };
  expect(
    mateState(facts({ candidate: failed as ZeropsCandidate, hqAway: "HQ is away." })).held,
  ).toEqual({ why: "HQ is away." });
  expect(mateState(facts({ hqAway: null })).held).toBeUndefined();
  const { hq: _placed, ...outside } = RUNNING.project;
  expect(
    mateState(facts({ candidate: { ...RUNNING, project: outside }, hqAway: "HQ is away." })).held,
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | if (act === "mate_restart" && (held?.restarts || zeropsRestarts(candidate, false))) → if (act === "mate_restart" && held?.restarts)
it("ZV-MATEPRESS: Whoever holds the thing answers a press on a Mate: Zerops its Restart while HQ is away or knows no computer of it, HQ all else, and a right that is not the reader's stays absent through an outage; breaks: a hanging Mate waits for an HQ that cannot restart it", () => {
  const away = { why: "HQ is away.", restarts: true } as const;
  const with_ = (not?: string): ZeropsCandidate => ({
    ...RUNNING,
    project: {
      ...RUNNING.project,
      hq: {
        ...RUNNING.project.hq!,
        mate: {
          ...RUNNING.project.hq!.mate!,
          may: [
            { act: "mate_restart", ...(not === undefined ? {} : { not, line: not }) },
            { act: "mate_deletion" },
          ],
        },
      },
    },
  });
  const press = (...given: Parameters<typeof matePress>) => matePress(...given).kind;
  expect([
    press(with_(), undefined, "mate_restart"),
    press(with_(), away, "mate_restart"),
    press(with_(), { why: away.why }, "mate_restart"),
    press(with_("operation_in_flight"), undefined, "mate_restart"),
    press(with_("mate_service_unknown"), undefined, "mate_restart"),
    press(with_("admin"), away, "mate_restart"),
    press(with_(), undefined, "mate_deletion"),
  ]).toEqual(["offered", "offered", "held", "held", "offered", "absent", "offered"]);
  expect(matePress(with_(), away, "mate_deletion")).toEqual({ kind: "held", why: away.why });
  expect(press(STOPPED_PLAIN, undefined, "mate_start")).toBe("offered");
});

/** A stopped project HQ places nowhere, with no Mate container: Zerops' alone. */
const { hq: _noPlacement, ...PLAIN_PROJECT } = RUNNING.project;
const STOPPED_PLAIN: ZeropsCandidate = {
  key: "p-rye:plain",
  group: "unavailable",
  project: { ...PLAIN_PROJECT, status: "STOPPED" },
};
const plainViewer = (role: ZeropsOrgRole): MateViewerFacts => ({
  role,
  visibility: undefined,
  offers: undefined,
  handsOver: false,
});

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | ? facts.placementKnown && mayWork → ? facts.placementKnown
it("ZV173: A Read-only person is offered no Start on a stopped project HQ does not place; breaks: a person Zerops refuses is offered a write on a plain project", () => {
  const state = mateState(facts({ candidate: STOPPED_PLAIN, viewer: plainViewer("READ_ONLY") }));
  expect(state.operates).toBe(false);
  expect(state.verbs.start).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | ? facts.placementKnown && mayWork → ? false
it("ZV174: An Owner is offered Start on a stopped project HQ does not place, which has no entry from HQ; breaks: an Owner cannot start their own plain project", () => {
  const state = mateState(facts({ candidate: STOPPED_PLAIN, viewer: plainViewer("OWNER") }));
  expect(state.operates).toBe(true);
  expect(state.verbs.start).toBe(true);
  expect(mateStartOwner(STOPPED_PLAIN)).toBe("zerops");
});

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | ? facts.placementKnown && mayWork → ? mayWork
it("ZV175: Before HQ's first answer, and on a placed Mate whose entry has not arrived, nobody is offered a write that needs a role, an Owner included; breaks: a Read-only person is offered Start for as long as HQ takes to answer", () => {
  const before = mateState(
    facts({ candidate: STOPPED_PLAIN, placementKnown: false, viewer: plainViewer("OWNER") }),
  );
  expect([before.operates, before.verbs.start]).toEqual([false, false]);
  const placedStopped: ZeropsCandidate = {
    ...STOPPED_PLAIN,
    project: { ...RUNNING.project, status: "STOPPED" },
  };
  const unentered = mateState(
    facts({ candidate: placedStopped, viewer: { ...OWNER, visibility: undefined } }),
  );
  expect([unentered.operates, unentered.verbs.start]).toEqual([false, false]);
});

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | !COMING_UP.has(level.level) || level.overdue) → !COMING_UP.has(level.level) || true)
it("ZV160: Restart is offered where HQ takes it unless the platform or our own verb is already bringing it up and has not run past its cap, and Start only on a stopped Mate the platform is not moving; breaks: the menu offers a second Restart while the first is still coming up", () => {
  const restarts: Readonly<Record<ContainerLevel["level"], boolean>> = {
    unknown: true,
    ready: true,
    "address-unreachable": true,
    creating: false,
    provisioning: false,
    booting: true,
    restarting: false,
    updating: false,
    "needs-enable": true,
    "needs-update": true,
    "not-yet-available": true,
    inactive: true,
  };
  for (const [level, restart] of Object.entries(restarts) as ReadonlyArray<
    [ContainerLevel["level"], boolean]
  >) {
    expect(mateState(facts({ level: { level, overdue: false } })).verbs.restart).toBe(restart);
    // Past its cap, a stuck start is the person's to restart.
    expect(mateState(facts({ level: { level, overdue: true } })).verbs.restart).toBe(true);
  }
  expect(mateState(facts({ level: undefined })).verbs.restart).toBe(true);
  expect(mateState(facts({ taken: ["stop"] })).verbs.restart).toBe(false);
  expect(mateState(facts({ taken: [] })).verbs.restart).toBe(false);
  // A row without `service` has no container in its project.
  const starts: ReadonlyArray<readonly [Partial<ZeropsCandidate>, boolean]> = [
    [{ group: "unavailable", service: { id: "s", name: "zcp", status: "STOPPED" } }, true],
    [
      {
        group: "unavailable",
        project: { ...RUNNING.project, status: "STOPPED" },
      },
      true,
    ],
    [{ group: "ready", service: { id: "s", name: "zcp", status: "STOPPED" } }, false],
    [
      {
        group: "unavailable",
        project: { ...RUNNING.project, status: "STOPPED" },
        service: { id: "s", name: "zcp", status: "STARTING" },
      },
      false,
    ],
    [
      {
        group: "unavailable",
        project: { ...RUNNING.project, status: "STOPPING" },
        service: { id: "s", name: "zcp", status: "STOPPED" },
      },
      false,
    ],
    [
      {
        group: "unavailable",
        project: { ...RUNNING.project, status: "STOPPED" },
        missingContainer: true,
      },
      false,
    ],
    [
      {
        group: "unavailable",
        service: { id: "s", name: "zcp", status: "STOPPED" },
        creationFailed: { message: undefined },
      },
      false,
    ],
  ];
  const { service: _service, ...containerless } = RUNNING;
  for (const [over, start] of starts) {
    const candidate = { ...(over.service === undefined ? containerless : RUNNING), ...over };
    expect(mateState(facts({ candidate })).verbs.start).toBe(start);
    if (start) expect(mateStartOwner(candidate)).toBe("hq");
  }
});

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | stop: operates && mate && (turning || facts.taken.includes("stop")), → stop: operates && mate,
it("ZV176: Stop is offered where HQ takes it, whatever the listing says of the container; breaks: a Mate that updates offers a Stop HQ refuses", () => {
  for (const [service, taken, stop] of [
    ["ACTIVE", ["restart", "stop"], true],
    ["CONTAINER_FAILED", ["restart", "stop"], true],
    ["UPGRADING", [], false],
    ["STOPPED", [], false],
    ["ACTIVE", [], false],
  ] as const) {
    const candidate: ZeropsCandidate = {
      ...RUNNING,
      service: { id: "s-zcp", name: "zcp", status: service },
    };
    expect(mateState(facts({ candidate, taken })).verbs.stop).toBe(stop);
  }
});

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | if (arrival === "coming") return state("setup", { ...NO_VERBS, delete: remove }); → if (false) return state("setup", { ...NO_VERBS, delete: remove });
it("ZV161: A Mate whose shared birth is open holds its birth's own menu, one still coming up holds Delete alone, and one whose container has no deployment has failed and offers no Start and no Redeploy; breaks: a Mate whose setup stalls offers Restart beside Delete, or a browser deploys a birth HQ owns", () => {
  const birth = mateState(facts({ coming: { kind: "coming", birth: { attention: false } } }));
  expect(birth.menu).toBe("birth");
  expect(birth.verbs.restart).toBe(false);

  const coming = mateState(facts({ coming: { kind: "coming" } }));
  expect(coming.menu).toBe("setup");
  expect(
    Object.entries(coming.verbs).filter(([, verb]) => verb !== false && verb !== "no"),
  ).toEqual([["delete", true]]);

  const noDeploy = {
    ...RUNNING,
    group: "unavailable" as const,
    service: { id: "s-zcp", name: "zcp", status: "READY_TO_DEPLOY" as const },
  };
  const failed = mateState(facts({ candidate: noDeploy, coming: { kind: "failed" } }));
  expect(failed.verbs.start).toBe(false);
  expect(Object.keys(failed.verbs)).not.toContain("redeploy");
});

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | ...state("setup", { ...NO_VERBS, delete: viewer?.handsOver === true }), → ...state("setup", { ...NO_VERBS, delete: true }),
it("ZV-MOVEDVERBS: A Mate another organization has offers Delete alone, to the organization's Owner or Admin; breaks: its maker is offered Restart or a Delete HQ refuses", () => {
  const candidate: ZeropsCandidate = {
    ...RUNNING,
    project: {
      ...RUNNING.project,
      hq: {
        appId: "app-bakery",
        appName: "Bakery",
        kind: "mate",
        mate: { elsewhereSince: "2026-12-30T10:00:00.000Z" },
      },
    },
  };
  const offered = (handsOver: boolean) =>
    Object.entries(mateState(facts({ candidate, viewer: { ...OWNER, handsOver } })).verbs).flatMap(
      ([verb, offers]) => (offers === true ? [verb] : []),
    );
  expect([offered(true), offered(false)]).toEqual([["delete"], []]);
});

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | !mate.keyWithoutProject → true
it("ZV-KEYSTOP: If Zerops refused the key, an Owner can hand the stopped Mate over before starting it.", () => {
  const candidate: ZeropsCandidate = {
    ...RUNNING,
    group: "unavailable",
    project: { ...RUNNING.project, hq: { ...RUNNING.project.hq!, mate: { keyRefused: true } } },
    service: { ...RUNNING.service!, status: "STOPPED" },
  };
  expect(mateState(facts({ candidate })).verbs).toMatchObject({ start: false, assign: true });
  const hq = {
    ...candidate.project.hq!,
    mate: { keyRefused: true, keyWithoutProject: true },
  } as const;
  const outside = { ...candidate, project: { ...candidate.project, hq } };
  expect(mateState(facts({ candidate: outside })).verbs.start).toBe(true);
});

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | && !mate.automated) return null → ) return null
it("ZV-AUTOSTART: A stopped automated Mate whose key was refused can start, since nobody hands it over", () => {
  const stopped = (automated: boolean): ZeropsCandidate => ({
    ...RUNNING,
    project: {
      ...RUNNING.project,
      status: "STOPPED",
      hq: { ...RUNNING.project.hq!, mate: { keyRefused: true, automated } },
    },
  });
  expect(mateStartOwner(stopped(true))).toBe("hq");
  expect(mateStartOwner(stopped(false))).toBe(null);
});
