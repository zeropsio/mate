import type { HqProjectMay } from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";
import { AtomRegistry } from "effect/reactivity";
import { HqBirthOffer, HqBirthOperation, type HqBirth } from "../../zerops/hq/client.ts";
import { readBirthIntent } from "../../zerops/birthIntent.ts";
import { hqStructureFamily } from "../families/hqNavigation.ts";
import { recorded } from "../__fixtures__/recorded.ts";
import { liveZerops, ORG, processValue } from "../__fixtures__/account.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { membershipInputs } from "../__fixtures__/membership.ts";
import { makeAccountStore } from "../store.ts";
import {
  birthAddressOf,
  birthDeleteOf,
  birthPresentation,
  CREATE_PROJECT_ROLE_REFUSED,
  birthStepsFor,
  birthProgressOf,
  sharedBirths,
  type SharedBirth,
} from "./birthProgress.ts";
const plan = {
  projectName: "Shop - Ada",
  recipe: { kind: "none" },
  agents: ["codex"],
  standUp: false,
  automated: false,
  placement: { role: "dev", name: "Ada", chief: false },
  location: null,
};
const failedAt = "2026-11-05T10:00:00.000Z";
const acceptedAt = "2026-11-19T10:00:00.000Z";
const running: HqBirth = {
  id: "birth",
  face: "rose:seal",
  madeBy: "ada",
  intent: plan,
  operation: { kind: "birth", phase: "accepted", acceptedAt, at: acceptedAt },
  state: "running",
  offers: ["delete"],
};

const decodeBirths = Schema.decodeUnknownSync(
  Schema.Struct({
    births: Schema.Array(
      Schema.Struct({ operation: HqBirthOperation, offers: Schema.Array(HqBirthOffer) }),
    ),
  }),
);
/**
 * What HQ's recorded delivery offers on the birth it shows; nothing once the birth ended. HQ sends a
 * birth's offers in the navigation's reset and its end in the values that follow.
 */
const answeredOffers = (
  name: string,
  frame: "scope-reset" | "scope-values" = "scope-reset",
): ReadonlyArray<HqBirthOffer> =>
  recorded(frame, `mate-hq/navigation.birth.${name}`)
    .values.filter((v) => v.key.startsWith("structure:"))
    .flatMap((v) => decodeBirths(v.value).births)
    .flatMap((b) => b.offers);

// witness: packages/client-runtime/src/data/projections/birthProgress.ts |       offer === "continue" || → (offer === "continue" && person.editRecord) ||
it("PJ135: A birth offers Continue, Delete or its project's deletion only where HQ offers it and the person's live permission allows it; breaks: a bound birth offers its maker a Delete HQ refuses, or a person without the right is offered one", () => {
  const nobody = { addMate: false, editRecord: false };
  const everyone = { addMate: true, editRecord: true };
  const examples = [
    // HQ names the reader in its Continue: kept whatever their permission.
    { offers: ["continue"], person: nobody, offered: ["continue"] },
    { offers: ["end"], person: nobody, offered: ["end"] },
    { offers: [], person: everyone, offered: [] },
    { offers: ["delete"], person: { addMate: true, editRecord: false }, offered: ["delete"] },
    // A running birth that bound no project: HQ offers its Delete, kept for a person with the right.
    { offers: answeredOffers("running"), person: everyone, offered: ["delete"] },
    { offers: ["delete"], person: { addMate: false, editRecord: true }, offered: [] },
    {
      offers: ["delete_project"],
      person: { addMate: false, editRecord: true },
      offered: ["delete_project"],
    },
    { offers: ["delete_project"], person: { addMate: true, editRecord: false }, offered: [] },
    // A bound birth HQ gives no offer (its create in flight, its deletion running) offers its
    // maker no Delete.
    { offers: answeredOffers("ended", "scope-values"), person: everyone, offered: [] },
    // A waiting bound birth: its maker continues it, and deletes its project only with the right.
    {
      offers: answeredOffers("waiting-token-expired"),
      person: { addMate: true, editRecord: false },
      offered: ["continue"],
    },
    {
      offers: answeredOffers("waiting-token-expired"),
      person: everyone,
      offered: ["continue", "delete_project"],
    },
  ] as const;
  const offeredOf = (offers: ReadonlyArray<HqBirthOffer>, person: typeof nobody) => {
    const deletes = birthDeleteOf({ state: "failed", offers }, person, "creating-project", false);
    return [
      ...birthStepsFor(offers, person),
      ...(deletes === "birth" ? ["delete"] : deletes === "project" ? ["delete_project"] : []),
    ];
  };
  expect(examples.map(({ offers, person }) => offeredOf(offers, person))).toEqual(
    examples.map(({ offered }) => offered),
  );
  // A birth HQ deletes now offers no Delete, whatever HQ's list still says.
  expect(
    birthDeleteOf({ state: "failed", offers: ["delete"] }, everyone, "creating-project", true),
  ).toBe(null);
});

// witness: packages/client-runtime/src/data/projections/birthProgress.ts | birth.state === "running" && → birth.state !== "failed" &&
it("PJ144: A running birth HQ offers no Delete holds Delete, drawn and not pressable, for a person HQ offers its Mate's record and for nobody else; breaks: a new Mate has no menu while it comes up, or one that failed promises a Delete that never comes", () => {
  const examples = [
    { state: "running", offers: [], editRecord: true, held: true },
    { state: "running", offers: [], editRecord: true, phase: "deleting-project", held: false },
    { state: "running", offers: [], editRecord: false, held: false },
    { state: "running", offers: ["delete"], editRecord: true, held: false },
    { state: "waiting_for_maker", offers: ["continue"], editRecord: true, held: false },
    { state: "failed", offers: [], editRecord: true, held: false },
    { state: "awaiting_link", offers: ["delete_project"], editRecord: true, held: false },
  ] as const;
  expect(
    examples.map(
      (birth) =>
        birthDeleteOf(
          birth,
          { addMate: true, editRecord: birth.editRecord },
          "phase" in birth ? birth.phase : "creating-project",
          false,
        ) === "held",
    ),
  ).toEqual(examples.map(({ held }) => held));
});

// witness: packages/client-runtime/src/data/projections/birthProgress.ts | offer.edit.kind === "allowed" → offer.edit.kind !== "unknown"
it("PJ134: A bound birth HQ ended with a failure offers Delete of its project only to a person HQ offers its Mate's record; breaks: a Read only person is offered a Delete HQ refuses", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  liveZerops({
    running: [],
    projects: [{ id: "p1", name: "Shop - Ada" }],
    services: [],
  }).forEach(store.dispatch);
  membershipInputs("READ_ONLY", true).forEach(store.dispatch);
  const say = (record: HqProjectMay[number]) =>
    seedHqNavigation(store, ORG, {
      structure: {
        may: [],
        apps: [
          {
            id: "app",
            name: "Shop",
            projects: [
              {
                projectId: "p1",
                name: "Shop - Ada",
                kind: "mate",
                may: [record],
                mate: { face: "rose:seal", birthId: "birth" },
              },
            ],
            births: [
              {
                ...running,
                projectId: "p1",
                operation: {
                  kind: "birth",
                  phase: "import_accepted",
                  acceptedAt,
                  at: failedAt,
                  failure: {
                    step: "import",
                    code: "build_failed",
                    at: failedAt,
                    origin: "zerops_process",
                  },
                },
                state: "failed",
                offers: ["delete_project"],
              },
            ],
          },
        ],
        ungrouped: [],
      },
    });
  say({ act: "edit_mate_record", not: "not_project_admin" });
  const read = store.data.project(sharedBirths, { orgId: ORG, personId: "ada" });
  const stop = registry.subscribe(read, () => registry.get(read), { immediate: true });
  expect(registry.get(read).open).toMatchObject([{ state: "failed", deletes: null }]);
  say({ act: "edit_mate_record" });
  expect(registry.get(read).open).toMatchObject([{ state: "failed", deletes: "project" }]);
  stop();
  store.close();
  registry.dispose();
});
// witness: packages/client-runtime/src/data/projections/birthProgress.ts | reason: importFailure → reason: null
it("PJ59: An accepted import that failed blocks another import and keeps the platform's reason", () => {
  const failed = processValue({
    id: "i1",
    projectId: "p1",
    status: "FAILED",
    actionName: "stack.create",
    failReason: "No capacity.",
  });
  expect(
    birthProgressOf({
      birth: {
        projectId: "p1",
        importProcessId: "i1",
        operation: { kind: "birth", phase: "import_accepted", acceptedAt, at: acceptedAt },
      },
      service: null,
      importProcess: failed,
    }),
  ).toMatchObject({
    phase: "import-accepted",
    next: { kind: "blocked" },
    reason: "No capacity.",
  });
});

// witness: packages/client-runtime/src/data/projections/birthProgress.ts | ...(birth.adopted === true ? { adopted: true as const } : {}), → ...(birth.adopted === true ? {} : {}),
it("PJ67: An adopted birth is marked adopted, so deleting it leaves its existing project", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  liveZerops({ running: [], projects: [{ id: "p1", name: "Existing" }], services: [] }).forEach(
    store.dispatch,
  );
  membershipInputs("OWNER").forEach(store.dispatch);
  const adopted = { ...running, projectId: "p1", adopted: true };
  seedHqNavigation(store, ORG, {
    structure: {
      may: [],
      apps: [
        { id: "app", name: "Shop", may: [{ act: "add_mate" }], projects: [], births: [adopted] },
      ],
      ungrouped: [],
    },
  });
  const read = store.data.project(sharedBirths, { orgId: ORG, personId: "ada" });
  const stop = registry.subscribe(read, () => registry.get(read), { immediate: true });
  expect(registry.get(read).open).toMatchObject([{ id: "birth", adopted: true, deletes: "birth" }]);
  stop();
  store.close();
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/birthProgress.ts | (HQ_BIRTH_LEFT as ReadonlyArray<string>).includes(left), → left !== "",
it("PJ137: An adopted birth carries what HQ says its attempt left in the project, in HQ's order, reading past a thing this build does not know, and a birth HQ names nothing of carries nothing; breaks: the Delete dialog names a thing HQ never said, or drops the Mate key HQ now refuses", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  liveZerops({ running: [], projects: [{ id: "p1", name: "Existing" }], services: [] }).forEach(
    store.dispatch,
  );
  membershipInputs("OWNER").forEach(store.dispatch);
  const adopted = {
    ...running,
    projectId: "p1",
    adopted: true,
    left: ["zcp_service", "mate_key", "service_accounts", "mate_tag", "zcp_enabled"],
  };
  const made = { ...running, id: "made" };
  seedHqNavigation(store, ORG, {
    structure: {
      apps: [{ id: "app", name: "Shop", projects: [], births: [adopted, made] }],
      ungrouped: [],
    },
  });
  const read = store.data.project(sharedBirths, { orgId: ORG, personId: "ada" });
  const stop = registry.subscribe(read, () => registry.get(read), { immediate: true });
  expect(registry.get(read).open.map(({ id, left }) => ({ id, left }))).toEqual([
    { id: "birth", left: ["zcp_service", "mate_key", "mate_tag", "zcp_enabled"] },
    { id: "made", left: undefined },
  ]);
  stop();
  store.close();
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/birthProgress.ts | const roleLive = membership.kind === "known" && read.phase(membership.scope) === "live"; → const roleLive = membership.kind === "known";
it("PJ96: A birth offers Delete only while its person's role is read live and HQ lets them add a Mate", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  liveZerops({ running: [], projects: [], services: [] }).forEach(store.dispatch);
  membershipInputs("OWNER").forEach(store.dispatch);
  const say = (add: HqProjectMay[number]) =>
    seedHqNavigation(store, ORG, {
      structure: {
        may: [],
        apps: [{ id: "app", name: "Shop", may: [add], projects: [], births: [running] }],
        ungrouped: [],
      },
    });
  say({ act: "add_mate" });
  const read = store.data.project(sharedBirths, { orgId: ORG, personId: "ada" });
  const stop = registry.subscribe(read, () => registry.get(read), { immediate: true });
  const actions = () => registry.get(read).open.map(({ deletes }) => deletes);
  expect(actions()).toEqual(["birth"]);
  say({ act: "add_mate", not: "cannot_create_projects" });
  expect(actions()).toEqual([null]);
  say({ act: "add_mate" });
  expect(actions()).toEqual(["birth"]);
  store.dispatch({
    kind: "stream",
    key: `zerops:${ORG}:organization-user:${ORG}`,
    now: 4,
    event: { kind: "fault", fault: { outcome: "transient", message: "disconnected" }, jitter: 0 },
  });
  expect(actions()).toEqual([null]);
  stop();
  store.close();
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/birthProgress.ts | offer === "end" || → false ||
it("PJ159: A Chief cleanup reads each deletion phase and failure in one row and offers End exactly as HQ does; breaks: a refused cleanup hides its project, a proof refusal claims it was kept, or a person loses or gains End", () => {
  const phases = ["delete_requested", "delete_accepted", "project_gone"] as const;
  const failureCases = [
    { failure: undefined, row: "Deleting its project…" },
    {
      failure: {
        step: "delete",
        code: "forbidden",
        at: failedAt,
        origin: "zerops",
        zerops: { words: "Deletion denied." },
      },
      row: "Mate could not delete the project Shop - Ada it created: delete it in Platform. Zerops refused: Deletion denied.",
    },
    {
      failure: {
        step: "prove",
        code: "forbidden",
        at: failedAt,
        origin: "zerops",
        zerops: { words: "Proof denied." },
      },
      row: "Proving project deletion · Zerops refused: Proof denied.",
    },
    {
      failure: { step: "create", code: "chief_already_registered", at: failedAt, origin: "hq" },
      row: "You already have a Chief.",
    },
  ] as const;
  const nobody = { addMate: false, editRecord: false };
  for (const phase of phases) {
    for (const { failure, row } of failureCases) {
      for (const offered of [false, true]) {
        const operation = {
          ...running.operation,
          phase,
          ...(failure === undefined ? {} : { failure }),
        };
        const offers = birthStepsFor(offered ? ["end"] : [], nobody);
        const birth: SharedBirth = {
          id: "birth",
          appId: "app",
          appName: "Shop",
          face: "rose:seal",
          projectId: null,
          importProcessId: null,
          intent: readBirthIntent(plan),
          startedAt: Date.parse(acceptedAt),
          progress: birthProgressOf({ birth: { operation }, service: undefined }),
          state: failure === undefined ? "running" : "failed",
          offers,
          deletes: null,
          ...(failure === undefined ? {} : { failure }),
        };
        const shown = birthPresentation(birth);
        expect(
          { row: shown.row, line: shown.line, actions: shown.actions },
          `${phase}/${failure?.step ?? "none"}/${offered}`,
        ).toEqual({
          row,
          line: row,
          actions: offered ? ["end-operation"] : [],
        });
      }
    }
  }
  const waiting: SharedBirth = {
    id: "birth",
    appId: "app",
    appName: "Shop",
    face: "rose:seal",
    projectId: null,
    importProcessId: null,
    intent: readBirthIntent(plan),
    startedAt: Date.parse(acceptedAt),
    progress: { phase: "deleting-project", next: { kind: "wait", for: "hq" }, reason: null },
    state: "waiting_for_maker",
    offers: ["continue", "end"],
    deletes: null,
    failure: { step: "delete", code: "token_expired", at: failedAt, origin: "hq" },
  };
  expect(birthPresentation(waiting)).toMatchObject({
    row: "Its Zerops sign-in ran out before it finished.",
    actions: ["continue-operation", "end-operation"],
  });
  expect(birthPresentation({ ...waiting, offers: ["end"] })).toMatchObject({
    row: "Its maker can continue it.",
    actions: ["end-operation"],
    waitsOnMaker: true,
  });
  // A birth that failed before its Mate was added says so plainly over its line; one waiting or
  // deleting does not.
  expect(birthPresentation(waiting).headline).toBeUndefined();
  expect(
    birthPresentation({
      ...waiting,
      progress: { phase: "creating-project", next: { kind: "wait", for: "hq" }, reason: null },
      state: "failed",
      offers: [],
    }).headline,
  ).toBe(`${readBirthIntent(plan)?.placement.name ?? "Mate"} could not be added to Shop.`);
  // Zerops refused its project to the person's role: said as who lacks which right and what to do,
  // never as Zerops' raw words, which stay under Details.
  const roleRefused = birthPresentation({
    ...waiting,
    progress: { phase: "creating-project", next: { kind: "wait", for: "hq" }, reason: null },
    state: "failed",
    offers: [],
    failure: {
      step: "create",
      code: "insufficientPermissions",
      at: failedAt,
      origin: "zerops",
      zerops: {
        words: "Insufficient permissions",
        status: 403,
        error: { code: "insufficientPermissions", message: "Insufficient permissions" },
        request: { method: "POST", path: "/project" },
      },
    },
  });
  expect(roleRefused.line).toBe(CREATE_PROJECT_ROLE_REFUSED);
  expect(roleRefused.line).not.toContain("Insufficient permissions");
});

// witness: packages/client-runtime/src/zerops/hq/client.ts |     "delete_requested", →     "unknown_requested",
it("PJ160: An application's cleanup and ordinary birth both decode for every cleanup phase and failure step, while an unknown phase stays unreadable; breaks: one cleanup hides every birth of the application", () => {
  const phases = ["delete_requested", "delete_accepted", "project_gone"] as const;
  const steps = ["delete", "prove"] as const;
  for (const phase of phases) {
    for (const step of steps) {
      const cleanup = {
        ...running,
        id: "cleanup",
        startedAt: acceptedAt,
        operation: {
          ...running.operation,
          phase,
          failure: {
            step,
            code: "refused",
            at: failedAt,
            origin: "zerops",
            zerops: { words: "No." },
          },
        },
        state: "failed",
        offers: ["end"],
      };
      const ordinary = { ...running, id: "ordinary", startedAt: acceptedAt };
      const decode = (birth: unknown) =>
        hqStructureFamily.hq!.decode({ id: "app", births: [birth, ordinary] }, "structure:app");
      expect(
        decode(cleanup)?.births?.map(({ id }) => id),
        `${phase}/${step}`,
      ).toEqual(["cleanup", "ordinary"]);
      expect(
        decode({ ...cleanup, operation: { ...cleanup.operation, phase: "future_unknown" } })
          ?.births,
      ).toBeUndefined();
    }
  }
});

// witness: packages/client-runtime/src/data/projections/birthProgress.ts | const stopped = birthStopped(birth.state); → const stopped = birthStopped(birth.state) || reason !== null;
it("PJ161: A birth HQ stopped is its own card, and one HQ runs or finished never is, whatever Zerops shows of its container; breaks: a Mate whose container failed shows Delete alone and never its restart", () => {
  const birth: SharedBirth = {
    id: "birth-1",
    appId: "shop",
    appName: "Shop",
    face: "slate:squircle",
    madeBy: "maker",
    projectId: "project-1",
    importProcessId: null,
    intent: undefined,
    startedAt: Date.parse("2026-11-21T10:00:00Z"),
    progress: { phase: "import-accepted", next: { kind: "wait", for: "container" }, reason: null },
    state: "running",
    offers: [],
    deletes: null,
  };
  const troubled = {
    phase: "container-starting",
    next: { kind: "wait", for: "container" },
    reason: "Container failed.",
  } as const;
  // Each state with the offers HQ makes its maker in it (mate-hq spec/protocol.md, births).
  const states = [
    { state: "running", offers: [], deletes: null },
    { state: "waiting_for_maker", offers: ["continue"], deletes: "project" },
    { state: "failed", offers: [], deletes: "project" },
    { state: "awaiting_link", offers: [], deletes: "project" },
    { state: "awaiting_registration", offers: [], deletes: null },
  ] as const;
  const examples = states.flatMap((held) =>
    [false, true].map((trouble) => ({
      ...birth,
      ...held,
      ...(trouble ? { progress: troubled } : {}),
    })),
  );
  expect(
    examples.map((example) => {
      const { stopped, attention, actions } = birthPresentation(example);
      return { stopped, attention, actions };
    }),
  ).toEqual([
    { stopped: false, attention: false, actions: [] },
    { stopped: false, attention: true, actions: [] },
    { stopped: true, attention: true, actions: ["continue-operation", "delete"] },
    { stopped: true, attention: true, actions: ["continue-operation", "delete"] },
    { stopped: true, attention: true, actions: ["delete"] },
    { stopped: true, attention: true, actions: ["delete"] },
    { stopped: false, attention: false, actions: ["delete"] },
    { stopped: false, attention: true, actions: ["delete"] },
    { stopped: false, attention: false, actions: [] },
    { stopped: false, attention: true, actions: [] },
  ]);
});

// witness: packages/client-runtime/src/data/projections/birthProgress.ts |   const born = births.born.find((entry) => entry.birthId === birthId); →   const born = births.born.find((entry) => entry.projectId === birthId);
it("PJ-BORN-ADDRESS: A birth's address leads to its open birth while HQ lists it, to the Mate its hello ended it in once HQ keeps only that Mate's birth id, and nowhere for an id HQ names nowhere; breaks: reloading a new project's address after its Mate is up says the Mate is not in the person's projects", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  liveZerops({ running: [], projects: [], services: [] }).forEach(store.dispatch);
  membershipInputs("ADMIN", false).forEach(store.dispatch);
  const read = store.data.project(sharedBirths, { orgId: ORG, personId: "ada" });
  const stop = registry.subscribe(read, () => registry.get(read), { immediate: true });
  expect(birthAddressOf(registry.get(read), "born-1")).toEqual({ kind: "reading" });
  seedHqNavigation(store, ORG, {
    structure: {
      apps: [
        {
          id: "app",
          name: "Shop",
          projects: [
            {
              projectId: "p1",
              name: "Shop - Ada",
              kind: "mate",
              mate: { face: "rose:seal", birthId: "born-1" },
            },
          ],
          births: [running],
        },
      ],
      ungrouped: [],
    },
  });
  const births = registry.get(read);
  expect(birthAddressOf(births, "born-1")).toEqual({ kind: "born", projectId: "p1" });
  expect(birthAddressOf(births, "birth")).toMatchObject({ kind: "open", birth: { id: "birth" } });
  expect(birthAddressOf(births, "elsewhere")).toEqual({ kind: "unknown" });
  stop();
  store.close();
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/birthProgress.ts | nowMs >= deadline → nowMs > deadline
it("PJ-WEB-SETUP: Only a running Mate still awaiting hello ten minutes after success gets the warning", () => {
  const endedAt = Date.parse(acceptedAt);
  const setup: SharedBirth = {
    id: "setup",
    appId: "shop",
    appName: "Shop",
    face: "",
    projectId: "p",
    importProcessId: null,
    intent: readBirthIntent(plan),
    startedAt: endedAt - 60000,
    endedAt,
    state: "awaiting_link",
    progress: { phase: "container-starting", next: { kind: "wait", for: "hello" }, reason: null },
    offers: [],
    deletes: "project",
  };
  const show = (birth: SharedBirth, age = 600000) => birthPresentation(birth, endedAt + age).row;
  expect(show(setup, 599999)).not.toContain("has not connected");
  expect(show(setup)).toContain("Ada was made at");
  expect(show({ ...setup, state: "awaiting_registration" })).not.toContain("has not connected");
  expect(show({ ...setup, endedAt: endedAt + 1 })).not.toContain("has not connected");
  expect(show({ ...setup, endedAt: NaN })).not.toContain("has not connected");
  for (const why of ["service-observation", "service", "several-services", "container"] as const)
    expect(
      show({ ...setup, progress: { ...setup.progress, next: { kind: "wait", for: why } } }),
    ).not.toContain("has not connected");
  expect(show({ ...setup, progress: { ...setup.progress, reason: "Build stopped." } })).toContain(
    "Build stopped.",
  );
});

// witness: packages/client-runtime/src/data/projections/birthProgress.ts | reason ?? failureWords ?? warning ?? said → reason ?? warning ?? said ?? failureWords
it("PJ-WEB-SETUP-WAITS: A setup that waits for its maker's access says who continues it, over HQ's line for every reader; breaks: the maker is not told that Continue is theirs", () => {
  const birth: SharedBirth = {
    id: "setup",
    appId: "shop",
    appName: "Shop",
    face: "",
    projectId: null,
    importProcessId: null,
    intent: readBirthIntent(plan),
    startedAt: Date.parse(acceptedAt),
    state: "waiting",
    progress: { phase: "creating-project", next: { kind: "wait", for: "hq" }, reason: null },
    offers: ["continue"],
    deletes: null,
    failure: { step: "create", code: "access_lost", origin: "hq" },
    says: { word: "waiting", moving: false, line: "It waits." },
  } as unknown as SharedBirth;
  expect(birthPresentation(birth).row).not.toBe("It waits.");
  expect(birthPresentation({ ...birth, failure: undefined } as unknown as SharedBirth).row).toBe(
    "It waits.",
  );
});
