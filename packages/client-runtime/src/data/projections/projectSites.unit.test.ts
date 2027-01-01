import { expect, it } from "vite-plus/test";

import type { GroupFlowStop } from "../../zerops/groupFlow.ts";
import type { HqOperation } from "../../zerops/hq/client.ts";
import type { HqJob } from "../../zerops/hq/environments.ts";
import { PRODUCTION_FAILED } from "../../zerops/work/placeLine.ts";
import type { PlaceLineRead } from "./place/placeLine.ts";
import { applicationSites, sitesBesideWork } from "./project/projectSites.ts";

const AT = "2026-11-23T10:00:00.000Z";
const MERGED = "2".repeat(40);
const TITLE = "Show notes by tag";

const NO_LINES: PlaceLineRead = {
  releases: { kind: "waiting" },
  production: undefined,
  stages: undefined,
  rollsBackTo: undefined,
  places: {},
};

const stop = (id: string, name: string): GroupFlowStop => ({
  id,
  name,
  state: "deployed",
  version: undefined,
  served: undefined,
  source: undefined,
  addresses: [],
});

const operation = (kind: string, more: Partial<HqOperation> = {}): HqOperation => ({
  id: "op-1",
  kind,
  phase: "accepted",
  at: AT,
  acceptedAt: AT,
  ...more,
});

const mergeJob = (more: Partial<HqJob>): HqJob =>
  ({
    id: "merge-web-2",
    kind: "deploy",
    service: "web",
    sha: null,
    state: "building",
    cause: "merge",
    ref: MERGED,
    reason: null,
    appVersionId: null,
    processId: null,
    requestedBy: null,
    at: AT,
    endedAt: null,
    supersededBy: null,
    change: { number: 7, title: TITLE },
    ...more,
  }) as HqJob;

/** The places tag of an application whose places' projects are not read: only HQ's word speaks. */
const sites = (input: {
  readonly lines?: PlaceLineRead;
  readonly production?: GroupFlowStop;
  readonly stages?: ReadonlyArray<GroupFlowStop>;
  readonly jobs?: Readonly<Record<string, ReadonlyArray<HqJob>>>;
  readonly building?: boolean;
  readonly setup?: HqOperation | null | ReadonlyArray<HqOperation>;
  readonly releasing?: boolean;
  readonly removing?: ReadonlyArray<string>;
}) =>
  applicationSites({
    flow: {
      production:
        input.production === undefined
          ? { kind: "absent" }
          : { kind: "live", stop: input.production, line: "" },
      stages: input.stages ?? [],
    },
    lines: input.lines ?? NO_LINES,
    itemOf: () => undefined,
    buildingOf: () => input.building === true,
    jobsOf: (stopId) => input.jobs?.[stopId],
    setup:
      input.setup == null
        ? []
        : "id" in input.setup
          ? [input.setup]
          : (input.setup as ReadonlyArray<HqOperation>),
    releasing: input.releasing === true,
    removing: input.removing ?? [],
  });

const lapsed = { step: "grants", code: "token_expired", at: AT, origin: "zerops" };

// witness: packages/client-runtime/src/data/projections/project/projectSites.ts | hqOperationOf(setup, setup.kind).kind === "waiting" → hqOperationOf(setup, setup.kind).kind === "none"
it("PJ296: A project's menu row says Setting up while HQ adds a stage or a production or sets up a deploy key, says it stopped while it waits on its maker, and says nothing of it once it failed, or of none; breaks: the menu shows a setup nobody runs as running", () => {
  const cases: ReadonlyArray<readonly [HqOperation | null, string | undefined, string?]> = [
    [operation("environment"), "An environment is being set up", "Setting up"],
    [
      operation("environment", { failure: lapsed, continueBy: "u-1" }),
      "Setting up an environment stopped",
      "Setting up stopped",
    ],
    [
      operation("deploy_key", { failure: lapsed, continueBy: "u-1" }),
      "Setting up its deploy key stopped",
      "Setting up stopped",
    ],
    [
      operation("deploy_key", { phase: "key_requested" }),
      "Its deploy key is being set up",
      "Setting up",
    ],
    [operation("environment", { failure: { ...lapsed, code: "projectLimitReached" } }), undefined],
    [null, undefined],
  ];
  for (const [setup, sentence, word] of cases) {
    const { tag } = sites({ setup });
    expect(tag?.sentence, JSON.stringify(setup)).toBe(sentence);
    expect(tag?.word).toBe(word);
  }
});

// witness: packages/client-runtime/src/data/projections/project/projectSites.ts | open.length > 1 → open.length > 99
it("PJ-SETUP-EACH: A project's menu row counts the places HQ sets up side by side, each its own creation, and names the one where only one runs; breaks: two Stages created at once read as one setup (Karel #1372)", () => {
  const second = { ...operation("environment"), id: "op-environment-2" };
  expect({
    two: sites({ setup: [operation("environment"), second] }).tag?.sentence,
    one: sites({ setup: [operation("environment")] }).tag?.sentence,
  }).toEqual({ two: "2 places are being set up", one: "An environment is being set up" });
});

// witness: packages/client-runtime/src/data/projections/project/projectSites.ts | return { ...tagOf("busy", "Setting up", setupWords, stageKey("Stage")), quiet: true }; → return tagOf("busy", "Setting up", setupWords, stageKey("Stage"));
it("PJ-SETUP-QUIET: A project's menu row marks HQ setting up a Stage quietly, the same dot as the Stage being created; breaks: the menu's chip flips between Setting up and a dot while a Stage is created", () => {
  expect(sites({ setup: operation("environment") }).tag?.quiet).toBe(true);
});

// witness: packages/client-runtime/src/data/projections/project/projectSites.ts |         : input.removing.length > 0 && placed === undefined →         : false
it("PJ-REMOVING-QUIET: A project's menu row marks a Stage or Production HQ removes with the quiet dot a place being created has, named for the place, and two at once by their count; breaks: the menu shows nothing while a place of the project is removed (Karel 12-20 14:11)", () => {
  expect({
    one: sites({ removing: ["Stage 2"] }).tag,
    two: sites({ removing: ["Stage 2", "Production"] }).tag?.sentence,
    none: sites({}).tag,
  }).toEqual({
    one: { tone: "busy", word: "Being removed", sentence: "Stage 2 is being removed", quiet: true },
    two: "2 places being removed",
    none: undefined,
  });
});

// witness: packages/client-runtime/src/data/projections/project/projectSites.ts |       input.releasing || →       false ||
it("PJ297: A project's menu row marks Production being created quietly while HQ's Put live of the project runs or its first release goes out, a dot named Production being created, and says Deploying otherwise; breaks: the row grows a Deploying or Releasing word over a first setup, or shows nothing while Production is created", () => {
  const deploying = { production: stop("prod", "Production"), building: true };
  const made = {
    tone: "busy",
    word: "Being created",
    sentence: "Production being created",
    quiet: true,
  };
  const first: PlaceLineRead = {
    ...NO_LINES,
    production: { label: "prod", state: "releasing", next: "v0.1.0" } as never,
  };
  const later: PlaceLineRead = {
    ...NO_LINES,
    production: { label: "prod", state: "releasing", next: "v0.1.1", version: "v0.1.0" } as never,
  };
  expect({
    releasing: sites({ ...deploying, releasing: true }).tag,
    firstRelease: sites({ lines: first, production: stop("prod", "Production") }).tag,
    laterRelease: sites({ lines: later, production: stop("prod", "Production") }).tag?.quiet,
    otherwise: sites(deploying).tag?.word,
  }).toEqual({
    releasing: made,
    firstRelease: made,
    laterRelease: undefined,
    otherwise: "Deploying",
  });
});

const qa = stop("qa", "QA");

// witness: packages/client-runtime/src/data/projections/project/projectSites.ts | busy ??= tagOf("busy", "Deploying on Stage", words.line, section); → if (state.kind === "waiting") busy ??= tagOf("busy", "Deploying on Stage", words.line, section);
it("PJ298: The project row's places tag shows Stage busy when another merged change deploys to an already serving Stage", () => {
  for (const state of ["queued", "building"] as const) {
    const { tag } = sites({ stages: [qa], jobs: { qa: [mergeJob({ state })] } });
    expect(tag?.tone, state).toBe("busy");
    expect(tag?.sentence).toContain(TITLE);
  }
  expect(sites({ stages: [qa], jobs: { qa: [mergeJob({ state: "live" })] } }).tag).toBeUndefined();
  const setup = mergeJob({ cause: "env_added", change: null });
  expect(sites({ stages: [qa], jobs: { qa: [setup] } }).tag).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/project/projectSites.ts | sentenceOf(`“${title}” on Stage`, deployFollowText(state.job)) → deployFollowText(state.job)!
it("PJ-STAGE-UNKNOWN: The folded Stage tag names the change when the deploy result is unknown", () => {
  for (const state of ["unresolved", "unknown"] as const) {
    const { tag } = sites({ stages: [qa], jobs: { qa: [mergeJob({ state })] } });
    expect(tag?.sentence, state).toContain(TITLE);
  }
});

// witness: packages/client-runtime/src/data/projections/project/projectSites.ts | if (state.kind === "failed") return tagOf("amber", words.title, words.line, section); → if (state.kind === "failed") return tagOf("amber", words.title, words.title, section);
it("PJ299: The project row's places tag names which merged change a Stage did not take, with HQ's reason, while the previous version serves", () => {
  const reason = "The build command exited with code 1.";
  const failed = mergeJob({ state: "failed", reason, endedAt: AT });
  // A merge HQ named no change for (main moved on GitHub) says nothing.
  expect(sites({ stages: [qa], jobs: { qa: [{ ...failed, change: null }] } }).tag).toBeUndefined();
  const stage = stop("stage", "Stage");
  const { tag } = sites({
    stages: [stage, qa],
    jobs: { stage: [mergeJob({ state: "building" })], qa: [failed] },
  });
  expect(tag?.tone).toBe("amber");
  expect(tag?.word).toContain(TITLE);
  expect(tag?.sentence).toContain(reason);
});

// witness: packages/client-runtime/src/data/projections/project/projectSites.ts | !sameChange(job.change, leave) → true
it("PJ300: A project's row's places tag leaves a merged change's Stage deploy to the row's own Work when that Work is the change, and still says a Stage deploy of another merged change; breaks: a project's only Mate's row says Stage didn't take its change twice, in its line and in its places tag", () => {
  const failed = mergeJob({ state: "failed", reason: "exit 1", endedAt: AT });
  const besideOf = (jobs: ReadonlyArray<HqJob>, number: number) =>
    sites({ stages: [qa], jobs: { qa: jobs } }).besideWork.find(
      ({ change }) => change.number === number && change.title === TITLE,
    );
  expect({
    ownFailed: besideOf([failed], 7)?.tag,
    ownFailedCalm: besideOf([failed], 7)?.calm,
    ownBuilding: besideOf([mergeJob({ state: "building" })], 7)?.tag,
    otherFailed: besideOf([failed], 8),
    noWork: sites({ stages: [qa], jobs: { qa: [failed] } }).tag?.tone,
  }).toEqual({
    ownFailed: undefined,
    ownFailedCalm: true,
    ownBuilding: undefined,
    otherFailed: undefined,
    noWork: "amber",
  });
});

// witness: packages/client-runtime/src/data/projections/project/projectSites.ts | return work.releaseFailed ? (answer.besideRelease ?? answer) : answer; → return answer;
it("PJ301: A project's row's places tag leaves Production's failed release to the row's own Work when HQ says that release carries it, and still says it beside a Work it does not carry; breaks: a project's only Mate's row says its change's failed release twice, in its line and in a Release failed tag", () => {
  const failedProduction: PlaceLineRead = {
    ...NO_LINES,
    releaseEnded: "failed",
    production: { label: "prod", state: "failed" },
  };
  // p2-red: Stage did not take change #7, and the release carrying it failed on Production.
  const read = sites({
    lines: failedProduction,
    production: stop("prod", "Production"),
    stages: [qa],
    jobs: { qa: [mergeJob({ state: "failed", reason: "exit 1", endedAt: AT })] },
  });
  const beside = (number: number, releaseFailed: boolean) =>
    sitesBesideWork(read, { number, title: TITLE, releaseFailed });
  expect({
    carried: beside(7, true),
    notCarried: beside(7, false).tag?.word,
    otherWork: beside(8, true).tag?.sentence.includes(TITLE),
    noWork: sitesBesideWork(read, undefined).tag?.sentence.includes(TITLE),
  }).toEqual({
    carried: { tag: undefined, calm: true },
    notCarried: PRODUCTION_FAILED,
    otherWork: true,
    noWork: true,
  });
});

// witness: packages/client-runtime/src/data/projections/project/projectSites.ts |     if (stage.made === undefined) continue; →     continue;
it("PJ-STAGE-MADE-MARK: A project's menu row marks a Stage being created quietly, a dot with no word named Stage <name> being created with how far, and drops it once it runs; breaks: the menu shows nothing while a Stage is created, or a Coming up chip", () => {
  const made = { ...stop("s2", "Stage 2"), beingMade: { step: "adding the app", at: 1 } };
  const { tag } = sites({ stages: [made, qa] });
  expect(tag).toEqual({
    tone: "busy",
    word: "Being created",
    sentence: "Stage 2 being created · 2 of 4 · adding the app",
    quiet: true,
  });
  expect(sites({ stages: [stop("s2", "Stage 2"), qa] }).tag).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/project/projectSites.ts | stages.find(({ lacks }) => lacks?.restarting === false) → stages.find(() => false)
it("PJ-STAGELACKS-MENU: A project's menu row says in amber that its Stage misses a value, by its name, and while its readers restart that it is busy, not that something is wrong; breaks: nobody learns from the menu that a merge waits for their value", () => {
  const missing = [
    { id: "shared:SMTP_KEY", key: "SMTP_KEY", scope: "shared", holder: null, readers: ["web"] },
  ];
  const tagOf = (restarting: boolean) => {
    const lacking = { ...stop("stage", "Stage"), lacks: { missing, restarting } };
    return sites({ stages: [lacking as GroupFlowStop] }).tag;
  };
  expect([tagOf(false)?.word, tagOf(false)?.tone]).toEqual(["Missing a value", "amber"]);
  expect(tagOf(false)?.sentence).toContain("missing SMTP_KEY, read by web");
  expect(tagOf(true)?.word).toBe("Restarting");
});

const chipLines = (
  production: PlaceLineRead["production"],
  stage: PlaceLineRead["production"],
): PlaceLineRead =>
  ({
    ...NO_LINES,
    production,
    places: { qa: { chip: stage, down: [] } },
  }) as unknown as PlaceLineRead;
const bothPlaces = { production: stop("prod", "Production"), stages: [qa] };

// witness: packages/client-runtime/src/data/projections/project/projectSites.ts | tagOf("red", "Down", → tagOf("red", "Failing",
it("PJ-SITES-MENU: A project's menu row says of its places only that Production is down, deploys or did not go live, and that a Stage lacks a value or restarts; breaks: a Stage people set to Only manually reads as the Mate's trouble in the menu, for being behind its source", () => {
  const linesOf = (chip: { label: "prod" | "stage"; state: string }) =>
    chipLines(
      (chip.label === "prod" ? chip : { label: "prod", state: "ok" }) as never,
      (chip.label === "stage" ? chip : { label: "stage", state: "ok" }) as never,
    );
  const tagOf = (chip: Parameters<typeof linesOf>[0], more: object = {}) =>
    sites({ ...bothPlaces, lines: { ...linesOf(chip), ...more } }).tag?.word;
  const quiet = ["behind", "changed", "missing-key", "invalid-key", "unknown", "stopped"];
  for (const state of quiet)
    for (const label of ["prod", "stage"] as const)
      expect(tagOf({ label, state }), `${label} ${state}`).toBeUndefined();
  expect(tagOf({ label: "stage", state: "failed" })).toBeUndefined();
  // The facts speak, whatever word the place itself says.
  const down = { places: { prod: { serving: "down", down: [] } } };
  expect(tagOf({ label: "prod", state: "invalid-key" }, down)).toBe("Down");
  expect(tagOf({ label: "prod", state: "invalid-key" }, { releaseEnded: "failed" })).toBe(
    PRODUCTION_FAILED,
  );
});

// witness: packages/client-runtime/src/data/projections/project/projectSites.ts | return jobs.length === 0 ? [] → return jobs.length === 0 || placeOf(stop)?.chip.state === "invalid-key" ? []
it("PJ-SITES-KEY-MERGE: A project's menu row still names the merged change its Stage did not take where the Stage's deploy key stopped it; breaks: a refused key hides from the menu that a merged change never reached Stage", () => {
  const refused = mergeJob({ state: "failed", reason: "Its deploy key was refused.", endedAt: AT });
  const lines = chipLines({ label: "prod", state: "ok" }, { label: "stage", state: "invalid-key" });
  expect(sites({ ...bothPlaces, lines, jobs: { qa: [refused] } }).tag?.word).toContain(TITLE);
});

// witness: packages/client-runtime/src/data/projections/project/projectSites.ts | return git.blocked || → return
it("PJ-SITES-GIT: A project's menu row says that a Git place's push did not go through or that its next one cannot, and nothing of a push that is well; breaks: a remote that refused Mate's token shows nowhere in the menu", () => {
  const tagOf = (standing: string, blocked: boolean, state: string) =>
    sites({
      ...bothPlaces,
      lines: chipLines(
        { label: "prod", state, git: { standing, blocked, line: "The remote's line" } } as never,
        { label: "stage", state: "ok" },
      ),
    }).tag?.word;
  expect([
    tagOf("refused", false, "failed"),
    tagOf("pushed", true, "ok"),
    tagOf("pushing", true, "releasing"),
    tagOf("pushed", false, "ok"),
  ]).toEqual(["Push needs attention", "Push needs attention", "Pushing", undefined]);
});
