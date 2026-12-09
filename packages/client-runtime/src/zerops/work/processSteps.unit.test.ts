import { expect, it } from "vite-plus/test";

import {
  processSteps,
  type CrewSetupProcess,
  type ProcessMate,
  type ProcessPerson,
  type ProcessReader,
  type ProcessStepView,
  type WorkProcess,
} from "./processSteps.ts";

const dana: ProcessPerson = { id: "dana", name: "Dana" };
const rhea: ProcessPerson = { id: "rhea", name: "Rhea" };
const lark: ProcessMate = { id: "lark", name: "Lark", tint: "violet" };
const nell: ProcessMate = { id: "nell", name: "Nell", tint: "olive" };
const theo: ProcessMate = { id: "theo", name: "Theo", tint: "sky" };
const pax: ProcessMate = { id: "pax", name: "Pax", tint: "coral" };
const edda: ProcessMate = { id: "edda", name: "Edda", tint: "amber" };
const crew = { name: "Feature crew", lead: nell, builders: [theo, pax, edda] };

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
};

function building(
  pieces: Extract<WorkProcess, { at: "building" }>["pieces"],
): Extract<WorkProcess, { at: "building" }> {
  return {
    process: "work",
    mate: lark,
    owner: dana,
    crew,
    at: "building",
    plan: { at: "2026-12-06T14:04:00Z" },
    tookMs: 0,
    pieces,
  };
}

const buildStep = (steps: ReadonlyArray<ProcessStepView>) => {
  const found = steps.find((item) => item.key === "build");
  if (found?.kind !== "step") throw new Error("no Build step");
  return found;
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
      quiet: ["ask-to-change"],
    },
  ];
  for (const { input, quiet } of cases) {
    const person = processSteps(input, reader(dana)).steps.find((step) => step.kind === "person");
    if (person?.kind !== "person") throw new Error("no person step");
    expect(person.quiet?.map(({ act, look }) => [act, look])).toEqual(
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

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | if (oldest === undefined || at < oldest.since) oldest = { key: row.id, since: at }; → if (oldest === undefined || at > oldest.since) oldest = { key: row.id, since: at };
it("WSA99: Of a step's waiting rows only one opens: the piece the person began answering, else the one waiting longest; breaks: a newer ask jumps ahead of an older one, or a half-answered piece folds away", () => {
  const cases = [
    {
      pieces: [
        { id: "wrap", title: "Wrap option", builder: theo, state: "review", since: minutesAgo(3) },
        {
          id: "fee",
          title: "$4 fee",
          builder: pax,
          state: "asks",
          since: minutesAgo(9),
          questions: [
            { id: "q1", text: "Per plant or per order?", choices: ["Per plant", "Per order"] },
          ],
        },
        { id: "tests", title: "Tests", builder: edda, state: "queued" },
      ],
      opens: "fee",
    },
    {
      pieces: [
        { id: "wrap", title: "Wrap option", builder: theo, state: "review", since: minutesAgo(5) },
        {
          id: "fee",
          title: "$4 fee",
          builder: pax,
          state: "asks",
          since: minutesAgo(2),
          questions: [
            {
              id: "q1",
              text: "Per plant or per order?",
              choices: ["Per plant", "Per order"],
              answer: { choice: "Per order", at: minutesAgo(9) },
            },
            {
              id: "q2",
              text: "On the line or in the total?",
              choices: ["On the line", "Only in the total"],
            },
          ],
        },
      ],
      opens: "fee",
    },
    {
      pieces: [
        { id: "wrap", title: "Wrap option", builder: theo, state: "review", since: minutesAgo(5) },
        {
          id: "fee",
          title: "$4 fee",
          builder: pax,
          state: "asks",
          since: minutesAgo(2),
          questions: [
            { id: "q1", text: "Per plant or per order?", choices: ["Per plant", "Per order"] },
          ],
        },
      ],
      opens: "wrap",
    },
  ] as const;
  for (const { pieces, opens } of cases) {
    const rows = buildStep(processSteps(building(pieces), reader(dana)).steps).rows ?? [];
    expect(rows.filter(({ open }) => open).map(({ key }) => key)).toEqual([opens]);
  }
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | waits: openKey !== undefined && mine, → waits: openKey === undefined && mine,
it("WSA100: A failed check opens under its piece with a press asking its builder to fix it, and its step becomes the reader's; breaks: a failure waits unseen in a closed row", () => {
  const { steps, current } = processSteps(
    building([
      {
        id: "wrap",
        title: "Wrap option",
        builder: theo,
        state: "failed",
        since: minutesAgo(4),
        word: "Check failed",
        reason: "The cart shows the fee twice.",
      },
      { id: "slip", title: "Packing slip", builder: edda, state: "running" },
    ]),
    reader(dana),
  );
  const build = buildStep(steps);
  expect(build.mark).toBe("yours");
  expect(steps[current]?.key).toBe("build");
  const failed = build.rows?.find(({ key }) => key === "wrap");
  expect(failed).toMatchObject({ open: true, glyph: "failed", body: { tone: "failed" } });
  const presses = failed?.body?.lines.flatMap((line) =>
    line.kind === "presses" ? line.presses : [],
  );
  expect(presses?.map(({ act, target }) => [act, target])).toEqual([["ask-to-fix", "wrap"]]);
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
  expect(merged({ tag: "v0.4.2", state: "ready" })).toMatchObject({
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

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | if (presser !== undefined && presser.id === reader.person.id) → if (presser !== undefined && presser.id !== reader.person.id)
it("WSA102: A failed release asks the person who pressed Release to release again, and shows everyone else the failed step without presses; breaks: a release nobody pressed asks a bystander, or the presser has no way to retry", () => {
  const release = {
    process: "release",
    tag: "v0.4.2",
    from: "v0.4.1",
    at: "failed",
    released: { by: dana, at: "2026-12-06T16:38:00Z" },
    mayRelease: true,
    fixer: lark,
    steps: [
      { id: "web", kind: "deploy", service: "web", state: "done", tookMs: 104_000 },
      {
        id: "api",
        kind: "deploy",
        service: "api",
        state: "failed",
        reason: "Health check: no answer after 60 s",
      },
      { id: "live", kind: "live", host: "plantshop.example" },
    ],
  } as const;
  const presser = processSteps(release, reader(dana)).steps.find(({ key }) => key === "api");
  expect(presser).toMatchObject({ kind: "person", tone: "failed" });
  expect(presser?.kind === "person" ? presser.presses.map(({ act }) => act) : []).toEqual([
    "release-again",
  ]);
  const bystander = processSteps(release, reader(rhea)).steps.find(({ key }) => key === "api");
  expect(bystander).toMatchObject({ kind: "step", mark: "failed", presses: [] });
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |         ...(ready && failed === undefined →         ...(false && failed === undefined
it("WSA121: A crew's set-up shows a row per builder while its copies are made and folds to one row, the copies' time together, once every copy stands; breaks: a finished set-up keeps its builders' rows open, or names no time", () => {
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
  expect(making?.kind === "step" ? making.rows?.map(({ key }) => key) : []).toEqual([
    "theo",
    "pax",
  ]);
  const stands = setUp([
    { mate: theo, state: "done", tookMs: 38_000 },
    { mate: pax, state: "done", tookMs: 95_000 },
  ]);
  expect(stands).toMatchObject({ kind: "step", mark: "done", time: "2m 13s" });
  expect(stands?.kind === "step" ? stands.rows : []).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |           ? { time: took === undefined || took < 1000 ? undefined : processTook(took) } →           ? { time: took === undefined ? undefined : processTook(took) }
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

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |                         builder.gone === true →                         false
it("WSA120: A crew's set-up offers its creator, for a builder's copy that was made and is gone since, Rebuild its copy, which has the crew make it again, and for a copy that could not be made, Ask the Mate to fix it; breaks: a gone copy sends the Mate off to remake it by hand where the crew never sees it, and the set-up stays failed", () => {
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
  const rows = step?.kind === "step" ? (step.rows ?? []) : [];
  expect(
    rows.map((row) => [
      row.key,
      (row.body?.lines ?? []).flatMap((line) =>
        line.kind === "presses" ? line.presses.map((press) => [press.act, press.label]) : [],
      ),
    ]),
  ).toEqual([
    ["theo", [["ask-to-fix", "Ask Lark to fix it"]]],
    ["pax", [["rebuild-copy", "Rebuild its copy"]]],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |         : question.choices.length > 0 →         : question.choices.length < 0
it("WSA122: A crewmate's question offers a press per choice where it has choices, else a field for the person's own answer; breaks: a question's choices go missing, or a question without choices cannot be answered", () => {
  const asks = (choices: ReadonlyArray<string>) =>
    building([
      {
        id: "fee",
        title: "$4 fee",
        builder: pax,
        state: "asks",
        since: minutesAgo(9),
        questions: [{ id: "q1", text: "Per plant or per order?", choices }],
      },
    ]);
  const bodyKinds = (choices: ReadonlyArray<string>) =>
    buildStep(processSteps(asks(choices), reader(dana)).steps).rows?.[0]?.body?.lines.map(
      ({ kind }) => kind,
    ) ?? [];
  expect(bodyKinds([])).toEqual(["said", "reply"]);
  expect(bodyKinds(["Per plant", "Per order"])).toEqual(["said", "presses"]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |                 rows: work.check.some(({ state }) => state !== "queued") →                 rows: work.check.some(({ state }) => state !== "never")
it("WSA147: A check HQ holds lists the parts that ran, and none where it was held before any part ran; breaks: a failed check stands over a waiting part named for the place the step already names", () => {
  const held = (check: ReadonlyArray<{ name: string; state: "queued" | "failed" }>) => {
    const { steps } = processSteps(
      {
        process: "work",
        mate: lark,
        owner: dana,
        step: { state: "making", word: "", tone: "quiet", waits: false },
        at: "checking",
        accepted: { by: dana, at: minutesAgo(30) },
        check,
        hold: {
          word: "No longer builds on main",
          failed: true,
          who: { kind: "person", person: dana },
        },
      },
      reader(dana),
    );
    const found = steps.find((item) => item.key === "check");
    if (found?.kind !== "step") throw new Error("no Check step");
    return (found.rows ?? []).map((row) => row.title);
  };
  expect(held([{ name: "Preview", state: "queued" }])).toEqual([]);
  expect(held([{ name: "app", state: "failed" }])).toEqual(["app"]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |     return step.kind === "person" && step.title === options.standing →     return step.kind === "person" && step.title === undefined
it("WSA148: The reader's step is titled You where the surface's head already says where the work stands in the same words, and keeps those words where no head says them; breaks: a held change's card says \"Can't merge\" in its head and again as the title of the box under it", () => {
  const word = "Can’t merge · GitHub disconnected";
  const titleOf = (standing: string | undefined) => {
    const { steps } = processSteps(
      {
        process: "work",
        mate: lark,
        owner: dana,
        step: { state: "making", word: "", tone: "quiet", waits: false },
        at: "checking",
        accepted: { by: dana, at: minutesAgo(30) },
        check: [{ name: "app", state: "done" }],
        hold: { word, failed: false, who: { kind: "person", person: dana } },
      },
      reader(dana),
      { standing },
    );
    return steps.find((item) => item.kind === "person")?.title;
  };
  expect(titleOf(word)).toBe("You");
  expect(titleOf(undefined)).toBe(word);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | work.site === true → work.site !== false
it("WSA168: A live change's step offers Open its site only where its host can open that site; breaks: the step shows Open its site and pressing it does nothing", () => {
  const live: WorkProcess = {
    process: "work",
    mate: lark,
    owner: dana,
    step: { state: "live", word: "", tone: "quiet", waits: false },
    at: "live",
    live: { tag: "v1.2.0" },
  };
  const presses = (work: WorkProcess) =>
    processSteps(work, reader(dana)).steps.flatMap((step) =>
      step.kind === "step" && step.key === "live" ? step.presses.map(({ act }) => act) : [],
    );
  expect(presses({ ...live, site: true })).toEqual(["open-site"]);
  expect(presses(live)).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |         work.merger.kind === "role" →         work.merger.kind === "mate"
it('WSA172: A checked change\'s Merge step names who merges only where HQ names a person, and names nobody where HQ names a role in place of people; breaks: a colleague reads "Merge · a merger", plumbing that names no one they could ask', () => {
  const checked = (merger: Extract<WorkProcess, { at: "checked" }>["merger"]): WorkProcess => ({
    process: "work",
    mate: lark,
    owner: dana,
    step: { state: "checked", word: "", tone: "quiet", waits: false },
    at: "checked",
    accepted: { by: dana, at: minutesAgo(30) },
    checkParts: 1,
    merger,
  });
  const mergeActor = (work: WorkProcess) => {
    const merge = processSteps(work, reader(rhea)).steps.find(({ key }) => key === "merge");
    return merge?.kind === "step" ? (merge.actor?.name ?? null) : merge?.title;
  };
  expect(mergeActor(checked({ kind: "role", words: "a merger" }))).toBeNull();
  expect(mergeActor(checked({ kind: "person", person: dana }))).toBe("Dana");
});
