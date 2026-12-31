import { parseFindingMessage, type ExceptionEntry } from "@t3tools/oxlint-plugin-t3code/exceptions";
import { ownerMapAnswer } from "@t3tools/oxlint-plugin-t3code/ownerMapView";
import { createOwnerMapRule } from "@t3tools/oxlint-plugin-t3code/rules/owner-map";
import { parseSync, visitorKeys } from "oxc-parser";
import { expect, it } from "vite-plus/test";
import { ownerMapSeeds } from "./check-guard-exceptions.ts";

const webPath = "apps/web/src/components/ReleaseCard.tsx";
const releaseCode = `
  import type { Release as ReleaseRecord } from "@t3tools/shared/hqRelease";
  import { releaseFailureOf as computeFailure } from "@t3tools/client-runtime/zerops/releases";
  function releaseFailure() { return releaseFailureOf(release); }
  const mayRollBack = release.rollBack;
`;

function findings(path: string, source: string, entries: ReadonlyArray<ExceptionEntry> = []) {
  const { program, errors } = parseSync("verdict.tsx", source);
  expect(errors).toEqual([]);
  const reports: Array<ReturnType<typeof parseFindingMessage>> = [];
  const rule = createOwnerMapRule(entries);
  const context = {
    filename: path,
    sourceCode: { text: source, getScope: () => ({ set: new Map(), upper: null }) },
    report: ({ message }: { message: string }) => reports.push(parseFindingMessage(message)),
  } as unknown as Parameters<typeof rule.create>[0];
  const visitor = rule.create(context) as Readonly<Record<string, (node: object) => void>>;
  function visit(node: unknown, parent: object | null) {
    if (node === null || typeof node !== "object" || !("type" in node)) return;
    const ast = node as Record<string, unknown> & { type: string; parent: object | null };
    ast.parent = parent;
    visitor[ast.type]?.(ast);
    for (const key of visitorKeys[ast.type] ?? []) {
      const child = ast[key];
      if (Array.isArray(child)) {
        for (const item of child) visit(item, ast);
      } else {
        visit(child, ast);
      }
    }
  }
  visit(program, null);
  return reports;
}

// witness: oxlint-plugin-t3code/rules/owner-map.ts | const row = view.definitions.get(name.name); → const row = view.wireTypes.get(name.name);
it("GA22: A client that repeats a mapped verdict gets the owner and answer in the lint finding", () => {
  const reports = findings(webPath, releaseCode);
  expect(reports.map((report) => report?.kind)).toEqual([
    "wire-type",
    "derive-use",
    "derive-define",
    "derive-use",
    "input",
  ]);
  for (const report of reports) {
    expect(report?.summary).toContain("release failure");
    expect(report?.summary).toContain("projectFlow");
  }
  expect(
    findings(webPath, `const crewRunStanding = () => null;`).map((report) => report?.kind),
  ).toEqual(["derive-define"]);
});

// witness: oxlint-plugin-t3code/rules/owner-map.ts | if (path === undefined || FIXTURE.test(path)) return {}; → if (path === undefined) return {};
it("GA23: The owner map guard permits an owner's derivation, its reader's input read, a family's decoding, and synthetic test and design inputs", () => {
  const derivation = releaseCode.replace("const mayRollBack = release.rollBack;", "");
  expect(
    findings("packages/client-runtime/src/data/projections/projectFlow.ts", derivation),
  ).toEqual([]);
  expect(
    findings("packages/client-runtime/src/zerops/releaseFacts.ts", "release.rollBack;"),
  ).toEqual([]);
  expect(
    findings("packages/client-runtime/src/data/families/service.ts", "row.subdomainAccess;"),
  ).toEqual([]);
  expect(findings("apps/web/src/components/ReleaseCard.test.tsx", releaseCode)).toEqual([]);
  expect(findings("apps/web/src/design/releases.states.tsx", releaseCode)).toEqual([]);
});

// witness: oxlint-plugin-t3code/rules/owner-map.ts | if (ledgered) remaining.set(key, count - 1); → if (ledgered) remaining.set(key, count);
it("GA24: A ledgered owner map finding covers one occurrence and cannot hide another occurrence in the same file", () => {
  const entry: ExceptionEntry = {
    path: webPath,
    kind: "derive-use",
    fingerprint: "call releaseFailureOf",
    owner: "release failure",
    reason: "The existing caller reads the release facts directly",
    expires: "owner-map",
  };
  const source = "releaseFailureOf(release);";
  expect(findings(webPath, source, [entry])).toEqual([]);
  expect(findings(webPath, `${source}\n${source}`, [entry])).toMatchObject([
    { kind: "derive-use", fingerprint: entry.fingerprint, ledgered: false },
  ]);
});

// witness: oxlint-plugin-t3code/ownerMapView.ts | const unread = ({ row }: InputRead) => guarded && row.inputs?.reader !== path; → const unread = ({ row }: InputRead) => guarded && foreign(row);
it("GA35: A module other than an input's reader that reads the input is refused, whatever it calls its copy; breaks: a renamed address rule in a new file or in another owner passes the gate", () => {
  const addressRule = {
    path: "packages/client-runtime/src/data/projections/placeRows.ts",
    source: `
      function placeLive(service, read, id) {
        const { subdomainAccess: on } = service;
        const routing = read.fact("publicRouting", id);
        return on || service.subdomainAccess === true || routing.kind === "known";
      }
    `,
  };
  const inputsOf = (path: string, source: string) =>
    findings(path, source).map((report) => [report?.kind, report?.fingerprint]);
  const expected = [
    ["input", "service.subdomainAccess"],
    ["input", "publicRouting"],
    ["input", "service.subdomainAccess"],
  ];
  expect(inputsOf(addressRule.path, addressRule.source)).toEqual(expected);
  const renamed = `
    const stageShows = (stack, reads, routingId) => {
      const { subdomainAccess: switchedOn } = stack;
      const held = reads.fact("publicRouting", routingId);
      return switchedOn || stack.subdomainAccess || held.kind === "known";
    };
  `;
  expect(inputsOf("apps/web/src/components/settings/SettingsPlaces.logic.ts", renamed)).toEqual(
    expected,
  );
  expect(
    inputsOf(
      "packages/client-runtime/src/data/projections/place/appAddresses.ts",
      addressRule.source,
    ),
  ).toEqual(expected);
  expect(
    findings(
      "packages/client-runtime/src/data/projections/place/applicationPlaces.ts",
      addressRule.source,
    ),
  ).toEqual([]);
});

// witness: scripts/check-guard-exceptions.ts | OWNER_MAP_NAMED_KINDS.has(entry.kind) && !baseMap.includes(JSON.stringify(entry.fingerprint)), → OWNER_MAP_NAMED_KINDS.has(entry.kind),
it("GA37: The owner map ledger admits new exceptions only for a name its base map does not hold yet; breaks: a new copy of a guarded input buys a ledger entry and passes", () => {
  const entry = (fingerprint: string, kind = "input"): ExceptionEntry => ({
    path: "packages/client-runtime/src/data/projections/placeRows.ts",
    kind,
    fingerprint,
    owner: "addresses and place names",
    reason: "Existing read of a raw input outside its reader.",
    expires: "owner-map",
  });
  const baseMap = 'inputs: { reader: "addresses.ts", fields: ["service.subdomainAccess"] }';
  expect(
    ownerMapSeeds(
      [
        entry("service.subdomainAccess"),
        entry("publicRouting"),
        entry("call releaseFailureOf", "derive-use"),
      ],
      baseMap,
    ),
  ).toEqual([entry("publicRouting")]);
});

// witness: oxlint-plugin-t3code/ownerMapView.ts | guarded && words.has(family) && !path.startsWith(`${row.directory}/`), → guarded && words.has(family) && !path.startsWith("packages/"),
it("GA46: A module outside an object's directory that reads its family is refused and told who owns it; breaks: a second projection works out the project's repositories from HQ's records and passes the gate", () => {
  const source = `
    export const repoCount = {
      derive: (read, key) => {
        const repos = read.fact("hqAppDetail", \`\${key.appId}/repos\`);
        const tier = read.fact("hqAppDetail", \`\${key.appId}/recipe:\${key.tier}\`);
        const releases = read.fact("hqAppDetail", \`\${key.appId}/releases\`);
        return [repos, tier, releases];
      },
    };
  `;
  const directory = "packages/client-runtime/src/data/projections/project";
  const outside = findings("packages/client-runtime/src/data/projections/repoCount.ts", source);
  expect(outside.map((report) => [report?.kind, report?.fingerprint])).toEqual([
    ["family", "hqAppDetail/repos"],
    ["family", "hqAppDetail/recipe:"],
  ]);
  expect(outside.every((report) => report?.summary.includes(directory))).toBe(true);
  expect(findings(`${directory}/repositories.ts`, source)).toEqual([]);
});

// witness: oxlint-plugin-t3code/rules/owner-map.ts | if (up.type === "TemplateLiteral") return; → if (up.type !== "TemplateLiteral") return;
it("GA61: A client source outside the press words' owner that repeats a press consequence, or a press presenter that writes its own sentence, is refused and told the owner; breaks: a review offer says Merge builds nothing in its own words and passes the gate", () => {
  const owner = "packages/client-runtime/src/zerops/applicationLadder.ts";
  const offer = `export const merge = (action) => ({ ...action, sentence: "Adds this change to main. Builds nothing." });`;
  const copied = findings("packages/client-runtime/src/zerops/work/changeReviewOffers.ts", offer);
  expect(copied.map((report) => [report?.kind, report?.fingerprint])).toEqual([
    ["copy", "Adds this change to main"],
  ]);
  expect(copied[0]?.summary).toContain(owner);
  const presenter = findings(
    "apps/web/src/components/zerops/PressWithSentence.tsx",
    `export const Merge = () => <Press sentence="Merges it now." />;`,
  );
  expect(presenter.map((report) => report?.kind)).toEqual(["copy"]);
  expect(findings(owner, offer)).toEqual([]);
});

// witness: oxlint-plugin-t3code/rules/owner-map.ts |       if (RECORD_WRAPPERS.has(name.name)) →       if (name.name === "Readonly")
it("GA51: A read of which builds failed is refused wherever its record is a work's: a work, a `Pick` of a Work row and an item of `appWorkRows`, never a release's; breaks: a surface that reads a Work row's failed builds through a `Pick` of the row or a list of rows calls the work failed on its own and passes the gate", () => {
  const source = `
    function builds({ failed }: Pick<AppWorkRow, "busy" | "failed">) { return failed; }
    const stage = appWorkRows(read, keys).map(({ failed }) => failed.includes("stage"));
    const own = work.failed;
    const released = release.failed;
  `;
  expect(
    findings("apps/web/src/components/WorkRows.logic.ts", source).map((report) => [
      report?.kind,
      report?.fingerprint,
    ]),
  ).toEqual([
    ["input", "HqWorkRow.failed"],
    ["input", "HqWorkRow.failed"],
    ["input", "HqWorkRow.failed"],
  ]);
});

// witness: oxlint-plugin-t3code/rules/owner-map.ts |         return type != null && namedType(type) ? false : kind.name.test(key); →         return kind.name.test(key);
it("GA52: A record's declared type says whose standing a read reads, whatever the record is called: a change typed as HQ's is refused, a Mate's own project change is not; breaks: a Mate's start or stop operation called `change` buys a ledger entry for HQ's change standing, or a typed HQ change read under another name passes", () => {
  const source = `
    function operation({ change: { standing } }: { readonly change: MateProjectChange }) { return standing; }
    function review({ draft: { standing } }: { readonly draft: HqChange }) { return standing; }
  `;
  expect(
    findings("apps/web/src/components/ChangeRows.logic.ts", source).map((report) => [
      report?.kind,
      report?.fingerprint,
    ]),
  ).toEqual([["input", "HqChange.standing"]]);
});

// witness: oxlint-plugin-t3code/rules/owner-map.ts | ["stands", [CHANGE, WORK]], →
it("GA-TASKSTANDS: What HQ says of a task is drawn by any window, while where a change or a work stands stays its projection's to read; breaks: a Board that draws HQ's own sentence buys a ledger entry, or a surface derives a second Stage standing", () => {
  const source = `
    function board(row: BoardRow) { return row.stands; }
    function bar(tasks: ReadonlyArray<HqAppTask>) { return tasks.map((task) => task.stands); }
    function sheet(change: HqChange) { return change.stands; }
    function card(work: HqWorkRow) { return work.stands; }
  `;
  expect(
    findings("apps/web/src/components/TaskRows.logic.ts", source).map((report) => [
      report?.kind,
      report?.fingerprint,
    ]),
  ).toEqual([
    ["input", "HqWorkVerdict.stands"],
    ["input", "HqWorkVerdict.stands"],
  ]);
});

// witness: oxlint-plugin-t3code/rules/owner-map.ts |   ["attention", [CREW_DIGEST]], →
it("GA-CREWDIGEST: Only the digest reader may join its three lists. Snapshots and bounds may use the same field names; breaks: a screen disagrees with Needs you or the guard flags unrelated reads", () => {
  const source = `
    function menu(digest: CrewDigest) { return [digest.waits, digest.attention, digest.readyTasks]; }
    function card(crew: CrewSnapshot) { return crew.attention; }
    const limits = [MATE_CREW_BOUNDS.waits, MATE_CREW_BOUNDS.readyTasks];
  `;
  expect(
    findings("apps/web/src/components/CrewRows.logic.ts", source).map(
      (report) => report?.fingerprint,
    ),
  ).toEqual(["CrewDigest.waits", "CrewDigest.attention", "CrewDigest.readyTasks"]);
});

// witness: oxlint-plugin-t3code/ownerMapView.ts | if (words.has(name) && refused(value)) picked.set(name, value); → if (refused(value)) picked.set(name, value);
it("GA-MAPVIEW: The guard cache keys a file by the map's lines whose words stand in it, a joined name included; breaks: every landing that adds a line to the map has the whole client linted again", () => {
  const answer = ownerMapAnswer(webPath, releaseCode);
  expect(answer).toContain("releaseFailureOf");
  expect(answer).toContain("FlowReleaseRow.rollBack");
  expect(answer).not.toContain("crewRunStanding");
  expect(ownerMapAnswer(webPath, `read.fact("hqApp" + "Detail", id);`)).toContain(
    "hqAppDetail/repos",
  );
});

// witness: oxlint-plugin-t3code/rules/owner-map.ts | types: new Set(["CrewRun"]), → types: new Set(),
it("GA-CREWSTATE: A foreign run-state read names its owner", () => {
  const source = `
    const words = [run.state, crew.run?.state, ownRun.state, change.state, check.state, lane.state];
    function card({ held: { state } }: { held: CrewRun }) { return state; }
  `;
  const reads = (path: string) => findings(path, source).map((report) => report?.fingerprint);
  expect(reads("apps/web/src/components/ask/CrewRunCard.tsx")).toEqual([
    "CrewRun.state",
    "CrewRun.state",
    "CrewRun.state",
    "HqChange.state",
    "CrewRun.state",
  ]);
  expect(reads("packages/client-runtime/src/zerops/crew/crewRunStanding.ts")).toEqual([
    "HqChange.state",
  ]);
  expect(reads(webPath)).toEqual(["HqChange.state", "CrewRun.state"]);
});

// witness: oxlint-plugin-t3code/rules/owner-map.ts | types: new Set(["CrewTask"]), → types: new Set(),
it("GA-CREWPIECE: A foreign piece-state read names its owner; breaks: a screen says a piece its run's stop put down was dropped", () => {
  const source = `
    const words = [task.state, piece?.task.state, proposedPiece.state, lane.state, check.state];
    function card({ held: { state } }: { held: CrewTask }) { return state; }
  `;
  const reads = (path: string) => findings(path, source).map((report) => report?.fingerprint);
  expect(reads("apps/web/src/components/zerops/crew/CrewRows.tsx")).toEqual([
    "CrewTask.state",
    "CrewTask.state",
    "CrewTask.state",
    "CrewTask.state",
  ]);
  expect(reads("packages/client-runtime/src/zerops/crew/crewPieceStands.ts")).toEqual([]);
  expect(reads(webPath)).toEqual(["CrewTask.state"]);
});
