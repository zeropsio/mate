import { acceptingPreviewBuild } from "../__fixtures__/acceptingPreviewBuild.ts";
import { checkWords } from "./checkWords.ts";
import { handOffers } from "@t3tools/shared/__fixtures__/changeOffers";
import { expect, it } from "vite-plus/test";

import {
  processSteps,
  type CrewSetupProcess,
  type ProcessMate,
  type ProcessPerson,
  type ProcessReader,
  type PutLiveProcess,
  type ReleaseProcess,
  type WorkProcess,
} from "./processSteps.ts";
import { sheetSendsBack } from "./changeCard.ts";
import { sheetFootPresses } from "./actPresses.ts";
import type { ProcessMergeAsk } from "./mergeAsk.ts";
import { PROCESS_STEP_WORDS } from "../phaseWords.ts";

const dana: ProcessPerson = { id: "dana", name: "Dana" };
const rhea: ProcessPerson = { id: "rhea", name: "Rhea" };
const lark: ProcessMate = { id: "lark", name: "Lark", tint: "violet" };
const nell: ProcessMate = { id: "nell", name: "Nell", tint: "olive" };
const theo: ProcessMate = { id: "theo", name: "Theo", tint: "sky" };
const pax: ProcessMate = { id: "pax", name: "Pax", tint: "coral" };

const now = Date.parse("2026-12-06T14:40:00Z");
const reader = (person: ProcessPerson): ProcessReader => ({
  person,
  now,
  clock: (iso) => iso.slice(11, 16),
});
/** A time within the hour before `now` (14:40), as the facts carry it. */
const minutesAgo = (minutes: number) =>
  `2026-12-06T14:${String(40 - minutes).padStart(2, "0")}:00Z`;

const draft: WorkProcess = {
  process: "work",
  mate: lark,
  owner: dana,
  step: { state: "making", word: "", tone: "quiet", waits: false },
  at: "draft",
  tookMs: 380_000,
  draft: 11,
  maySendBack: true,
};

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | look: index === 0 ? "primary" : "secondary", → look: index === 0 ? "secondary" : "primary",
it("WSA97: A Draft ready to accept is its owner's step right after Worked, with Accept as its one filled press; breaks: the person must look elsewhere to accept, or Accept reads as a side press", () => {
  const { steps, current } = processSteps(draft, reader(dana));
  expect(steps.map(({ kind }) => kind)).toEqual(["step", "person"]);
  expect(steps[0]).toMatchObject({ kind: "step", mark: "done" });
  expect(current).toBe(1);
  const person = steps[1];
  if (person?.kind !== "person") throw new Error("no person step");
  expect(person.tone).toBe("attention");
  expect(person.presses.filter(({ look }) => look === "primary").map(({ act }) => act)).toEqual([
    "accept-draft",
  ]);
  expect(person.quiet?.[0]?.act).toBe("ask-to-change");
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | ...(work.mayDrop === true ? [dropPress("quiet")] : []), → ...(work.mayDrop !== true ? [dropPress("quiet")] : []),
it("WSA150: The reader's step on a Draft ends its quiet presses with Drop where HQ offers the reader Drop, after asking its Mate to change it, and a crew piece's step offers no Drop; breaks: the person looks among the step's answers for Drop and finds it only in the ··· menu, or is offered a Drop HQ refuses", () => {
  const cases: ReadonlyArray<{
    readonly input: Parameters<typeof processSteps>[0];
    readonly quiet: ReadonlyArray<string>;
  }> = [
    { input: { ...draft, mayDrop: true }, quiet: ["ask-to-change", "drop"] },
    { input: draft, quiet: ["ask-to-change"] },
    {
      input: { process: "piece", id: "wrap", builder: theo, owner: dana, at: "review" },
      quiet: [],
    },
  ];
  for (const { input, quiet } of cases) {
    const person = processSteps(input, reader(dana)).steps.find((step) => step.kind === "person");
    if (person?.kind !== "person") throw new Error("no person step");
    expect((person.quiet ?? []).map(({ act, look }) => [act, look])).toEqual(
      quiet.map((act) => [act, "quiet"]),
    );
  }
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | const owns = work.owner.id === reader.person.id; → const owns = work.owner.id !== reader.person.id;
it("WSA98: Someone else's Draft is a waiting step naming who it waits on, with no press; breaks: a colleague is offered Accept on work that is not theirs", () => {
  const { steps } = processSteps(draft, reader(rhea));
  const last = steps.at(-1);
  expect(last).toMatchObject({ kind: "step", mark: "waiting", presses: [] });
  expect(last?.kind === "step" ? last.actor : undefined).toMatchObject({
    kind: "person",
    person: dana,
  });
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | release.state === "running" && release.total !== undefined → release.state === "ready" && release.total !== undefined
it("WSA101: Merged work ends in a link to the release that will carry it, carrying that release's meter while it runs and its failure once it fails; breaks: merged work looks finished while its release is stuck", () => {
  const merged = (release: NonNullable<Extract<WorkProcess, { at: "merged" }>["release"]>) =>
    processSteps(
      {
        process: "work",
        mate: lark,
        owner: dana,
        step: { state: "merged", word: "", tone: "quiet", waits: false },
        at: "merged",
        inMainAt: "2026-12-06T15:26:00Z",
        stage: "done",
        stageBuildMs: 125_000,
        release,
      },
      reader(dana),
    ).steps.at(-1);
  expect(merged({ state: "ready" })).toMatchObject({
    kind: "link",
    meter: undefined,
    word: undefined,
    press: { act: "open-release" },
  });
  expect(merged({ tag: "v0.4.2", state: "running", done: 2, total: 3 })).toMatchObject({
    kind: "link",
    meter: { done: 2, total: 3 },
  });
  expect(merged({ tag: "v0.4.2", state: "failed" })).toMatchObject({
    kind: "link",
    meter: undefined,
  });
  expect(merged({ tag: "v0.4.2", state: "failed" })).not.toMatchObject({ word: undefined });
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | press: { act: "open-release", ...PROCESS_PRESS.openRelease(release.tag), look: "quiet" }, → press: { act: "open-log", ...PROCESS_PRESS.openRelease(release.tag), look: "quiet" },
it("WSA-GOESOUT: Merged work's line to the release that carries it (Not live yet while its version is unread) is the press to its application's next release, the one the card and the sheet open through the next release's door; breaks: the underlined line looks pressable and does nothing, or opens the change again", () => {
  const link = processSteps(
    {
      process: "work",
      mate: lark,
      owner: dana,
      step: { state: "merged", word: "", tone: "quiet", waits: false },
      at: "merged",
      inMainAt: "2026-12-06T15:26:00Z",
      release: { state: "ready" },
    },
    reader(dana),
  ).steps.at(-1);
  if (link?.kind !== "link") throw new Error("no release link");
  expect([link.title, link.press.act]).toEqual(["Not live yet", "open-release"]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |       if (release.failedYours === true) →       if (release.released !== undefined)
it("WSA102: A failed release's step is the reader's own where the surface offers them a way out of it, and a plain failed step otherwise, whoever pressed Release; breaks: a reader the sheet offers Run again or Ask Mate sees no press, or the presser is given a step with nothing to press", () => {
  const release = {
    process: "release",
    tag: "v0.4.2",
    from: "v0.4.1",
    at: "failed",
    released: { by: dana, at: "2026-12-06T16:38:00Z" },
    mayRelease: true,
    frontDoor: { host: "plantshop.example", part: "web", open: true },
    cause: "Health check: no answer after 60 s",
    steps: [
      { name: "build", state: "done", at: null },
      { name: "deploy", state: "failed", at: "2026-12-06T16:39:44Z" },
      { name: "check", state: "next", at: null },
      { name: "live", state: "next", at: null },
    ],
  } as const;
  const deployOf = (process: ReleaseProcess, as: ProcessPerson) =>
    processSteps(process, reader(as)).steps.find(({ key }) => key === "deploy");
  expect(deployOf({ ...release, failedYours: true }, rhea)).toMatchObject({
    kind: "person",
    tone: "failed",
    cause: release.cause,
  });
  expect(deployOf(release, dana)).toMatchObject({ kind: "step", mark: "failed", presses: [] });
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |       meter: failed || ready ? undefined : { done, total: setup.builders.length }, →       meter: failed ? undefined : { done, total: setup.builders.length },
it("WSA121: A crew's set-up counts its copies while they are made and, once every copy stands, names the copies' time together in the count's place; breaks: a finished set-up keeps counting, or names no time", () => {
  const setUp = (builders: CrewSetupProcess["builders"]) =>
    processSteps(
      {
        process: "crew-setup",
        crew: { name: "Feature crew", lead: nell, builders: [theo, pax] },
        mate: lark,
        created: { by: dana },
        builders,
        next: "task",
      },
      reader(dana),
    ).steps.find(({ key }) => key === "set-up");
  const making = setUp([
    { mate: theo, state: "done", tookMs: 38_000 },
    { mate: pax, state: "running" },
  ]);
  expect(making).toMatchObject({ kind: "step", meter: { done: 1, total: 2 } });
  const stands = setUp([
    { mate: theo, state: "done", tookMs: 38_000 },
    { mate: pax, state: "done", tookMs: 95_000 },
  ]);
  expect(stands).toMatchObject({ kind: "step", mark: "done", time: "2m 13s" });
  expect(stands?.kind === "step" ? stands.meter : "no step").toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |       time: ready && took !== undefined && took >= 1000 ? processTook(took) : undefined, →       time: ready && took !== undefined ? processTook(took) : undefined,
it("WSA141: A crew's set-up that stands names no time where a copy's time was not recorded or its copies already stood; breaks: a crew set up hours ago reads as set up now", () => {
  const time = (builders: CrewSetupProcess["builders"]) => {
    const step = processSteps(
      {
        process: "crew-setup",
        crew: { name: "Feature crew", lead: nell, builders: [theo, pax] },
        mate: lark,
        created: { by: dana },
        builders,
        next: "task",
      },
      reader(dana),
    ).steps.find(({ key }) => key === "set-up");
    return step?.kind === "step" ? step.time : "no step";
  };
  expect([
    time([
      { mate: theo, state: "done", tookMs: 38_000 },
      { mate: pax, state: "done" },
    ]),
    time([
      { mate: theo, state: "done", tookMs: 0 },
      { mate: pax, state: "done", tookMs: 0 },
    ]),
    time([
      { mate: theo, state: "done", tookMs: 38_000 },
      { mate: pax, state: "done", tookMs: 95_000 },
    ]),
  ]).toEqual([undefined, undefined, "2m 13s"]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |   const gone = failures.find((builder) => builder.gone === true); →   const gone = failures.find((builder) => false);
it("WSA120: A crew's set-up offers its creator, for a builder's copy that was made and is gone since, Rebuild its copy, which has the crew make it again, and for a copy that could not be made, Ask the Mate to fix it, each for its own copy; breaks: a gone copy sends the Mate off to remake it by hand where the crew never sees it, and the set-up stays failed", () => {
  const step = processSteps(
    {
      process: "crew-setup",
      crew: { name: "Feature crew", lead: nell, builders: [theo, pax] },
      mate: lark,
      created: { by: dana },
      builders: [
        { mate: theo, state: "failed", reason: "npm ci exited 1" },
        { mate: pax, state: "failed", reason: "Its copy of Lark's code is missing", gone: true },
      ],
      next: "task",
    },
    reader(dana),
  ).steps.find(({ key }) => key === "set-up");
  expect(
    (step?.kind === "step" ? step.presses : []).map((press) => [
      press.act,
      press.label,
      press.target,
    ]),
  ).toEqual([
    ["ask-to-fix", "Ask Lark to fix it", "theo"],
    ["rebuild-copy", "Rebuild its copy", "pax"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | if (work.merger.kind === "role") → if (work.merger.kind === "mate")
it('WSA172: A checked change\'s Merge step names who merges only where HQ names a person, and names nobody where HQ names a role in place of people; breaks: a colleague reads "Merge · a merger", plumbing that names no one they could ask', () => {
  const checked = (merger: Extract<WorkProcess, { at: "checked" }>["merger"]): WorkProcess => ({
    process: "work",
    mate: lark,
    owner: dana,
    step: { state: "checked", word: "", tone: "quiet", waits: false },
    at: "checked",
    accepted: { by: dana, at: minutesAgo(30) },
    merger,
  });
  const mergeActor = (work: WorkProcess) => {
    const merge = processSteps(work, reader(rhea)).steps.find(({ key }) => key === "merge");
    return merge?.kind === "step" ? (merge.actor?.name ?? null) : merge?.title;
  };
  expect(mergeActor(checked({ kind: "role", words: "a merger" }))).toBeNull();
  expect(mergeActor(checked({ kind: "person", person: dana }))).toBe("Dana");
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | return whose.kind === "step" ? { ...whose, ...asks } : whose; → return whose;
it("WSA-MERGEASK: The Merge somebody else makes holds the card's presses in its sheet wherever the reader may ask for it, whether HQ names one merger or a role, and then no Send back stands under the steps; breaks: a Board row says Ask for a merge…, and the sheet it opens offers nobody to ask", () => {
  const jana: ProcessPerson = { id: "jana", name: "Jana" };
  const choice = { ...jana, picture: null, last: false, declined: false };
  const checked = (
    merger: Extract<WorkProcess, { at: "checked" }>["merger"],
    mergeAsking?: ProcessMergeAsk,
  ): WorkProcess => ({
    process: "work",
    offered: {
      reading: handOffers("send-back"),
      order: ["send-back"],
      waits: false,
      check: undefined,
      accepts: [],
      mergeAsking,
    },
    mate: lark,
    owner: dana,
    step: { state: "checked", word: "", tone: "quiet", waits: false },
    at: "checked",
    accepted: { by: dana, at: minutesAgo(30) },
    maySendBack: true,
    merger,
    mergeAsking,
  });
  const sheet = (work: WorkProcess) => {
    const merge = processSteps(work, reader(dana), { sheet: true }).steps.at(-1)!;
    return [merge.kind === "step" && merge.asks === true, sheetSendsBack(work, reader(dana))];
  };
  const says = (work: WorkProcess) => {
    const merge = processSteps(work, reader(dana), { sheet: true }).steps.at(-1)!;
    return merge.kind === "step" ? merge.remark : null;
  };
  const one = { kind: "person", person: jana } as const;
  const role = { kind: "role", words: "a merger" } as const;
  expect(sheet(checked(one, { choices: [choice], asked: [] }))).toEqual([true, false]);
  expect(sheet(checked(role, { choices: [choice], asked: [] }))).toEqual([true, false]);
  expect(sheet(checked(one, { choices: [], asked: [jana], mine: true }))).toEqual([true, false]);
  expect(sheet(checked(one))).toEqual([false, false]);
  expect(says(checked(one, { choices: [choice], asked: [] }))).toBeUndefined();
  expect(says(checked(one, { choices: [], asked: [jana], mine: true }))).toBe("asked by you");
  expect(says(checked(role, { choices: [], asked: [jana, rhea] }))).toBe(
    "Jana and Rhea, already asked",
  );
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |   const waitsFor = waitingOn(shown[current], reader); →   const waitsFor = waitingOn(shown[shown.length - 1], reader);
it("WSA-WAITSFOR: A line waits for a colleague only where the step under way is theirs to take, never at a step still ahead of a running one, nor at the reader's own; breaks: a colleague's face marks a step nobody can take yet, or the person's own step reads as someone else's", () => {
  const checked = (merger: ProcessPerson): WorkProcess => ({
    process: "work",
    mate: lark,
    owner: dana,
    step: { state: "checked", word: "", tone: "quiet", waits: false },
    at: "checked",
    accepted: { by: dana, at: minutesAgo(30) },
    merger: { kind: "person", person: merger },
  });
  const checking: WorkProcess = {
    offered: {
      reading: handOffers(),
      order: [],
      accepts: [],
      waits: false,
      mergeAsking: undefined,
      check: checkWords(acceptingPreviewBuild),
    },
    process: "work",
    mate: lark,
    owner: rhea,
    step: { state: "making", word: "", tone: "busy", waits: false },
    at: "checking",
    accepted: { by: rhea, at: minutesAgo(5) },
    check: [{ name: "app", state: "running" }],
  };
  const waits = (work: WorkProcess) => processSteps(work, reader(dana)).waitsFor?.id ?? null;
  expect([waits(checked(rhea)), waits(checked(dana)), waits(checking)]).toEqual([
    "rhea",
    null,
    null,
  ]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | const told = checkTells(work.offered, hold); → const told = false;
it("WSA-FAILEDSTEP: A failed check is said once in its sheet, at the one cross; the step under it says whose turn it is and holds the presses, and a hold the check says nothing of keeps its own words; breaks: Check failed, appstage didn't build, and right under it Appstage didn't build again in red beside the presses", () => {
  const failed = (word: string): WorkProcess => ({
    offered: {
      reading: handOffers("send-back"),
      order: ["send-back"],
      accepts: [],
      waits: false,
      mergeAsking: undefined,
      check: checkWords({
        ...acceptingPreviewBuild,
        check: {
          reason: "build",
          done: null,
          total: null,
          says: {
            word: "failed",
            label: "Check failed",
            line: "appstage didn’t build.",
            tone: "danger",
            moving: false,
            since: null,
            seen: null,
          },
        },
      }),
    },
    process: "work",
    mate: lark,
    owner: dana,
    step: { state: "checked", word: "", tone: "failed", waits: true },
    at: "checked",
    accepted: { by: dana, at: minutesAgo(30) },
    checkNotPassed: true,
    merger: { kind: "person", person: dana },
    hold: {
      word,
      failed: true,
      who: { kind: "person", person: dana },
      press: { act: "ask-to-fix", label: "Ask Lark to fix it", look: "primary" },
    },
  });
  const rows = (word: string, person: ProcessPerson) =>
    processSteps(failed(word), reader(person)).steps.flatMap((item) =>
      item.kind === "person"
        ? [[item.title, item.tone]]
        : item.kind === "step"
          ? [[item.act, item.mark]]
          : [],
    );
  expect(rows("appstage didn’t build", dana).slice(1, 3)).toEqual([
    ["Check failed", "failed"],
    ["You", "attention"],
  ]);
  expect(rows("appstage didn’t build", rhea).slice(1, 3)).toEqual([
    ["Check failed", "failed"],
    ["Fix", "waiting"],
  ]);
  expect(rows("conflicts with main", dana)[2]).toEqual(["Conflicts with main", "failed"]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |     return [{ act: "sign-in", label: SIGN_IN_WORDS.press, look: press.look }]; →     return [];
it("WSA-SIGNIN: A hold whose press asks the work's Mate offers Sign in in its place where the Mate needs the reader's sign-in first, and nothing to a reader who cannot ask it; breaks: a signed-out Mate is offered Ask it to fix it, a press that cannot wake it", () => {
  const held: WorkProcess = {
    process: "work",
    mate: lark,
    owner: dana,
    step: { state: "checked", word: "", tone: "failed", waits: true },
    at: "checked",
    accepted: { by: dana, at: minutesAgo(30) },
    checkNotPassed: true,
    merger: { kind: "person", person: dana },
    hold: {
      word: "Check didn't pass",
      failed: true,
      who: { kind: "person", person: dana },
      press: { act: "ask-to-fix", label: "Ask Lark to fix it", look: "primary" },
    },
  };
  const holdActs = (given: ProcessReader) => {
    const hold = processSteps(held, given).steps.find(({ key }) => key === "hold");
    return hold?.kind === "person" ? hold.presses.map(({ act, label }) => [act, label]) : null;
  };
  expect(holdActs(reader(dana))).toEqual([["ask-to-fix", "Ask Lark to fix it"]]);
  expect(holdActs({ ...reader(dana), asks: false, signIn: true })).toEqual([
    ["sign-in", "Sign in"],
  ]);
  expect(holdActs({ ...reader(dana), asks: false })).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | (run.started === undefined || failed) && run.mayPress → run.started === undefined && run.mayPress
it("WSA-PUTLIVE-STEPS: A first Put live keeps the same rows from ready to its stop: the reader's press, production set up, then the release's build, deploy, check and live; stopped, the step that failed says why and the press is the reader's again in the same slot; breaks: a stopped run hides where it stopped, or offers no way to put it live again", () => {
  const ahead = (["build", "deploy", "check", "live"] as const).map((name) => ({
    name,
    state: "next" as const,
    at: null,
  }));
  const ready: PutLiveProcess = {
    process: "put-live",
    mayPress: true,
    setup: { state: "next" },
    parts: ["app", "db"],
    steps: ahead,
    tag: "v0.1.0",
  };
  const keys = (process: PutLiveProcess) =>
    processSteps(process, reader(dana)).steps.map(({ key }) => key);
  expect(keys(ready)).toEqual(["put-live", "setup", "build", "deploy", "check", "live"]);
  const running = processSteps(
    { ...ready, started: { by: dana, at: minutesAgo(2) }, setup: { state: "now", since: now } },
    reader(dana),
  );
  expect(running.steps.map(({ key }) => key)).toEqual(keys(ready));
  expect(running.steps[0]?.kind).toBe("step");
  expect(running.steps[running.current]?.key).toBe("setup");
  const stopped = processSteps(
    {
      ...ready,
      started: { by: dana, at: minutesAgo(2) },
      setup: { state: "failed", cause: "Zerops refused: project limit reached" },
    },
    reader(dana),
  );
  expect(stopped.steps.map(({ key }) => key)).toEqual(keys(ready));
  expect(stopped.steps[0]?.kind).toBe("person");
  const setup = stopped.steps[1];
  expect(setup?.kind === "step" ? [setup.mark, setup.cause] : undefined).toEqual([
    "failed",
    "Zerops refused: project limit reached",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | run.unreached === false ? PUT_LIVE_STEP.liveAhead : PUT_LIVE_STEP.live → run.unreached === true ? PUT_LIVE_STEP.live : PUT_LIVE_STEP.liveAhead
it("WSA-PUTLIVE-UNREACHED: A first Put live whose choice gives no part a public address ends in Live, one that gives some part one in Live at its own address, and one whose choice nobody read in Live; breaks: the sheet promises an address nobody asked for", () => {
  const last = (unreached: boolean | undefined) => {
    const run: PutLiveProcess = {
      process: "put-live",
      mayPress: true,
      setup: { state: "next" },
      parts: ["worker"],
      steps: [{ name: "live", state: "next", at: null }],
      unreached,
    };
    const step = processSteps(run, reader(dana)).steps.at(-1);
    return step?.kind === "step" ? step.act : undefined;
  };
  expect([last(true), last(false), last(undefined)]).toEqual([
    "Live",
    "Live at its own address",
    "Live",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |   return state === "failed" && name === "build" && finding === DEPLOY_NOT_BUILT →   return state === "failed" && name === "build" && finding !== undefined
it("WSA-NOTBUILT: A release's failed build step reads Didn't build where HQ's cause of its job says Zerops never started it, and Build failed otherwise, on a release's steps, whoever's they are, and a Put live's alike, while a failed deploy step keeps its own words; breaks: a build the platform paused is headed Build failed in red, as if the person's code broke it", () => {
  const failedAt = (step: "build" | "deploy") =>
    (["build", "deploy", "check", "live"] as const).map((name) => ({
      name,
      state: name === step ? ("failed" as const) : ("next" as const),
      at: name === step ? minutesAgo(1) : null,
    }));
  const release = (step: "build" | "deploy", finding: string | undefined, yours: boolean) =>
    ({
      process: "release",
      tag: "v0.4.2",
      at: "failed",
      released: { by: dana, at: minutesAgo(3) },
      mayRelease: true,
      steps: failedAt(step),
      finding,
      failedYours: yours,
    }) satisfies ReleaseProcess;
  const putLive = (step: "build" | "deploy", finding: string | undefined) =>
    ({
      process: "put-live",
      mayPress: false,
      setup: { state: "done" },
      parts: ["app"],
      steps: failedAt(step),
      tag: "v0.1.0",
      finding,
    }) satisfies PutLiveProcess;
  const heading = (process: ReleaseProcess | PutLiveProcess, step: string) => {
    const view = processSteps(process, reader(dana)).steps.find(({ key }) => key === step);
    return view?.kind === "person" ? view.title : view?.kind === "step" ? view.act : undefined;
  };
  const cases = [
    [
      "release, not built",
      heading(release("build", "deploy_not_built", false), "build"),
      "Didn't build",
    ],
    [
      "release, theirs, not built",
      heading(release("build", "deploy_not_built", true), "build"),
      "Didn't build",
    ],
    ["release, code", heading(release("build", "deploy_failed", false), "build"), "Build failed"],
    ["release, no cause", heading(release("build", undefined, false), "build"), "Build failed"],
    [
      "release, deploy",
      heading(release("deploy", "deploy_not_built", false), "deploy"),
      "Deploy failed",
    ],
    ["Put live, not built", heading(putLive("build", "deploy_not_built"), "build"), "Didn't build"],
    ["Put live, code", heading(putLive("build", "deploy_failed"), "build"), "Build failed"],
  ] as const;
  for (const [name, got, want] of cases) expect([name, got]).toEqual([name, want]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | fact.state === "failed" && release.unknown === true → fact.state === "failed" && release.unknown === undefined
it("WSA-NOTKNOWNSTEP: The step a release stopped on says the deploy status is unknown where HQ cannot tell how it ended; breaks: the sheet says the build failed where nobody knows it", () => {
  const release = {
    process: "release",
    tag: "v0.4.2",
    at: "failed",
    unknown: true,
    released: { by: dana, at: minutesAgo(3) },
    mayRelease: true,
    steps: [{ name: "build", state: "failed", at: minutesAgo(1) }],
    failedYours: false,
  } as const satisfies ReleaseProcess;
  const step = processSteps(release, reader(dana)).steps.find(({ key }) => key === "build");
  expect(step).toMatchObject({ kind: "step", act: "Deploy status unknown", mark: "waiting" });
});

/** The acts of a release's sheet where HQ gives no steps of it. */
const actsWithoutSteps = (
  end: Pick<ReleaseProcess, "unknown"> & Partial<Pick<ReleaseProcess, "at">>,
) =>
  processSteps(
    {
      process: "release",
      tag: "v0.4.2",
      at: "failed",
      released: { by: dana, at: minutesAgo(3) },
      mayRelease: true,
      steps: [],
      failedYours: false,
      ...end,
    },
    reader(dana),
  ).steps.map((step) => (step.kind === "step" ? step.act : step.kind));

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | if (release.unknown === true) → if (false)
it("WSA-NOTKNOWN-NOSTEP: A release whose end HQ cannot tell and whose steps it never recorded says so after its start; breaks: the sheet of an old release says only that it started", () => {
  expect(actsWithoutSteps({ unknown: true })).toEqual(["Release started", "Deploy status unknown"]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | return release.at === "failed" → return release.at !== "failed"
it("WSA-FAILED-NOSTEP: An older release that did not go live, of which HQ gives no steps, says so after its start, and one that went live adds nothing; breaks: the sheet of a failed release says only that it started", () => {
  expect(actsWithoutSteps({})).toEqual(["Release started", "Not live"]);
  expect(actsWithoutSteps({ at: "live" })).toEqual(["Release started"]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |   if (run.waitsOnReader !== true || !run.mayPress) return steps; →   return steps;
it("WSA-PUTLIVE-WAITS: A Put live that stopped at its release's review or for the reader's Continue holds the reader's own step, where the run stopped, before the first step still ahead; breaks: the sheet says it waits for the person and offers nothing to press", () => {
  const ahead = (["build", "deploy", "check", "live"] as const).map((name) => ({
    name,
    state: "next" as const,
    at: null,
  }));
  const atReview: PutLiveProcess = {
    process: "put-live",
    started: { by: dana, at: minutesAgo(5) },
    mayPress: true,
    waitsOnReader: true,
    setup: { state: "done" },
    parts: ["app", "db"],
    steps: ahead,
    tag: "v0.1.0",
  };
  const said = (process: PutLiveProcess) =>
    processSteps(process, reader(dana)).steps.map(({ key, kind }) => `${kind}:${key}`);
  expect(said(atReview)).toEqual([
    "step:put-live",
    "step:setup",
    "person:yours",
    "step:build",
    "step:deploy",
    "step:check",
    "step:live",
  ]);
  expect(said({ ...atReview, setup: { state: "now" } }).indexOf("person:yours")).toBe(2);
  expect(said({ ...atReview, mayPress: false })).not.toContain("person:yours");
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | return [crewStep(work, work.crew, builder, reader)]; → return [];
it("WSA-CREWTELL: While a crew's run works in a Draft its steps end in the crew's work, whose one press for its owner is Tell the crew… naming the lead, with no Accept step and no Send back; once the run ended, Accept is the owner's step again; breaks: the person is offered Send back, which sets its Mate reworking the Draft the crew lands into", () => {
  const crew = { name: "Feature crew", lead: nell, builders: [theo, pax] };
  const atWork: WorkProcess = {
    ...draft,
    changing: true,
    crew: { ...crew, run: { environmentId: "wren", crewId: "main" } },
  };
  const writes = [{ press: "accept" }, { press: "send-back" }];
  const sheet = (work: WorkProcess, person: ProcessPerson) => {
    const { steps } = processSteps(work, reader(person));
    return {
      steps: steps.map((each) =>
        each.kind === "step"
          ? [each.key, each.mark, each.presses.map(({ act, tip }) => [act, tip])]
          : [each.key, each.kind],
      ),
      foot: sheetFootPresses(writes, {
        unmapped: false,
        steps,
        sendsBack: sheetSendsBack(work, reader(person)),
      }).map(({ press }) => press),
    };
  };
  expect(sheet(atWork, dana)).toEqual({
    steps: [
      ["build", "running", [["tell-crew", "Nell gets your note and the crew goes on with it."]]],
    ],
    foot: [],
  });
  expect(sheet(atWork, rhea)).toEqual({ steps: [["build", "running", []]], foot: [] });
  const ended = sheet({ ...draft, crew }, dana);
  expect(ended.steps.at(-1)).toEqual(["accept", "person"]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |     work.crew === undefined || work.crew.built !== undefined →     work.crew === undefined
it("WSA-CREWHISTORY: Once a crew's run in a Draft ended, its steps tell the crew's part as one step of what it built, with the crew's faces, and its Mate's work after it as the Mate's; breaks: the Draft keeps naming the crew as who works on it after its Mate took it over", () => {
  const crew = { name: "Feature crew", lead: nell, builders: [theo, pax] };
  const ended: WorkProcess = {
    ...draft,
    crew: { ...crew, built: { pieces: 12, environmentId: "wren", crewId: "main" } },
  };
  const { steps } = processSteps(ended, reader(dana));
  expect(
    steps.map((each) =>
      each.kind === "step"
        ? [each.key, each.act, each.actor?.kind === "crew" ? each.actor.name : each.actor?.kind]
        : [each.key, each.kind],
    ),
  ).toEqual([
    ["crew", "Built 12 pieces", "Feature crew"],
    ["build", "Worked", "mate"],
    ["accept", "person"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | : release.frontDoor === undefined || release.frontDoor.open → : release.frontDoor === undefined || !release.frontDoor.open
it("WSA-OPENSAT: A release's Live step names production's front door before it answers, as where it opens once its part is up, then as where it is live once it answers, with no press of its own; breaks: the Live step names whichever part opened first, or calls a site live that does not answer yet", () => {
  const live = (frontDoor: ReleaseProcess["frontDoor"], state: "now" | "done") =>
    processSteps(
      {
        process: "release",
        tag: "v0.4.2",
        at: state === "done" ? "live" : "running",
        released: { by: dana, at: "2026-12-06T16:38:00Z" },
        mayRelease: true,
        frontDoor,
        steps: [{ name: "live", state, at: state === "done" ? "2026-12-06T16:41:00Z" : null }],
      },
      reader(dana),
    ).steps.find(({ key }) => key === "live");
  const shop = { host: "shop.example", part: "app" };
  const opensAt = PROCESS_STEP_WORDS.opensAt(shop.host, shop.part);
  expect(live({ ...shop, open: false }, "now")).toMatchObject({ act: opensAt });
  expect(live({ ...shop, open: false }, "done")).toMatchObject({ act: opensAt, presses: [] });
  expect(live({ ...shop, open: true }, "done")).toMatchObject({
    act: PROCESS_STEP_WORDS.liveAt(shop.host),
    presses: [],
  });
  expect(live(undefined, "done")).toMatchObject({
    act: PROCESS_STEP_WORDS.liveAt(undefined),
    presses: [],
  });
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | ...(work.mainChecks ?? []).flatMap(mainCheckStep), → ...[],
it("WSA-MAIN-CI: Work merged unchecked says under Merged what GitHub's checks on main do: running with its count, the first that failed linked to its page, unreadable or no longer watched with HQ's reason, a quiet tick once passed, nothing once no check reported; breaks: a forced merge that broke main reads as merged and fine", () => {
  const ci = (check: Partial<import("./processSteps.ts").ProcessMainCheck>) =>
    processSteps(
      {
        process: "work",
        mate: lark,
        owner: dana,
        step: { state: "merged", word: "", tone: "quiet", waits: false },
        at: "merged",
        inMainAt: "2026-12-06T14:30:00Z",
        mainChecks: [
          {
            verdict: "running",
            done: 0,
            total: 0,
            failed: [],
            reason: null,
            watch: "watching",
            ...check,
          },
        ],
      },
      reader(dana),
    ).steps.flatMap((step) =>
      step.kind === "step" && step.key.startsWith("main-checks")
        ? [[step.mark, step.act, step.meter, step.tagUrl, step.cause]]
        : [],
    );
  expect(ci({ done: 1, total: 3 })).toEqual([
    ["running", "GitHub checks running on main", { done: 1, total: 3 }, undefined, undefined],
  ]);
  expect(
    ci({
      verdict: "failed",
      done: 3,
      total: 3,
      watch: "finished",
      failed: [{ name: "build", url: "https://github.com/o/r/actions/runs/1" }],
    }),
  ).toEqual([
    [
      "failed",
      "GitHub's build failed on main",
      undefined,
      "https://github.com/o/r/actions/runs/1",
      undefined,
    ],
  ]);
  expect(ci({ verdict: "unreadable", watch: "stopped", reason: "GitHub answered 403" })).toEqual([
    ["stopped", "GitHub's checks on main unreadable", undefined, undefined, "GitHub answered 403"],
  ]);
  expect(
    ci({ verdict: "none", watch: "stopped", reason: "No check reported in 30 minutes" }),
  ).toEqual([
    [
      "stopped",
      "No GitHub check reported on main",
      undefined,
      undefined,
      "No check reported in 30 minutes",
    ],
  ]);
  expect(ci({ verdict: "passed", done: 2, total: 2, watch: "finished" })).toEqual([
    ["done", "GitHub's checks passed on main", undefined, undefined, undefined],
  ]);
  expect(ci({ verdict: "none", watch: "finished" })).toEqual([]);
});
