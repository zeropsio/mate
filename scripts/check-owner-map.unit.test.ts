import { OWNER_MAP, type OwnerRow } from "@t3tools/oxlint-plugin-t3code/ownerMap";
import { expect, it } from "vite-plus/test";
import { baselineOf, checkOwnerMap, inspectOwnerMap } from "./check-owner-map.ts";

const place = "apps/web/src/place.ts";
const project = "packages/client-runtime/src/project.ts";
const empty = { exports: {}, clones: {} };

const releaseTarget = `
export function rollBackTarget(id: number): number;
export function rollBackTarget(id: string): number;
export function rollBackTarget(id: string | number) { return Number(id); }
`;

const workTotal = (name: string, input: string, total: string) => `
function ${name}(${input}: Record<string, number>) {
  let ${total} = 0;
  ${Array.from({ length: 34 }, (_, index) => `${total} += ${input}.stage${index};`).join("\n")}
  return ${total};
}
`;

const copy = new Map([
  [place, workTotal("sumTarget", "stage", "sum")],
  [project, workTotal("sumRelease", "release", "total")],
]);

// witness: scripts/check-owner-map.ts | if (definitions.length > 1) → if (definitions.length > 2)
it("GA25: A second cross-file definition of an exported client name is refused", () => {
  const firstOwner = new Map([
    [place, releaseTarget],
    ["apps/web/src/index.ts", 'export { rollBackTarget } from "./place.ts";'],
    ["packages/effect-acp/src/place.ts", releaseTarget],
  ]);
  const imported = ["packages/effect-acp"];
  expect(checkOwnerMap(inspectOwnerMap([], firstOwner, imported), empty, empty)).toEqual([]);

  const duplicates = new Map(firstOwner).set(
    project,
    "export function rollBackTarget() { return 1; }",
  );
  expect(checkOwnerMap(inspectOwnerMap([], duplicates, imported), empty, empty)).toEqual([
    `Duplicate export rollBackTarget in ${place}, ${project}`,
  ]);

  const shared: OwnerRow = {
    concept: "release target",
    owner: [place, project],
    answer: ["rollBackTarget"],
    derive: [],
  };
  expect(checkOwnerMap(inspectOwnerMap([shared], duplicates, imported), empty, empty)).toEqual([]);
});

// witness: scripts/check-owner-map.ts | if (name === "Route" && fileRoutePath.test(path)) continue; → if (name === "Route") continue;
it("GA+1: A page's route module may export `Route`, the name the router requires of every page, while any other client file exporting it is still a duplicate; breaks: a new page needs an allowance the gate refuses, or `Route` escapes the duplicate check outside the routes", () => {
  const route = "export const Route = createFileRoute()({});";
  const pages = new Map([
    ["apps/web/src/routes/_chat.group.$groupId.index.tsx", route],
    ["apps/web/src/routes/_chat.group.$groupId.board.tsx", route],
  ]);
  expect(checkOwnerMap(inspectOwnerMap([], pages, []), empty, empty)).toEqual([]);

  const outside = new Map(pages).set("apps/web/src/routes/-door.ts", route).set(place, route);
  expect(checkOwnerMap(inspectOwnerMap([], outside, []), empty, empty)).toEqual([
    `Duplicate export Route in apps/web/src/routes/-door.ts, ${place}`,
  ]);
});

// witness: scripts/check-owner-map.ts | if (match.other === undefined) repeated.push(match); → if (match.other === undefined && match.count > 2) repeated.push(match);
it("GA26: A new client file that copies more than 200 normalized tokens is refused", () => {
  const imports = `import { ${Array.from({ length: 90 }, (_, index) => `stage${index}`).join(", ")} } from "stages";`;
  const onlyImports = new Map([
    [place, `${imports}\nexport const label = \`Stage \${stage1}\`;`],
    [project, `${imports}\nexport const title = \`Release \${stage2}\`;`],
  ]);
  expect(checkOwnerMap(inspectOwnerMap([], onlyImports, []), empty, empty)).toEqual([]);
  const sources = new Map(
    [...onlyImports].map(([path, source]) => [path, source + copy.get(path)]),
  );
  expect(checkOwnerMap(inspectOwnerMap([], sources, []), empty, empty)).toEqual([
    expect.stringMatching(
      /Cross-file clone.*apps\/web\/src\/place\.ts.*packages\/client-runtime\/src\/project\.ts/u,
    ),
  ]);
});

// witness: scripts/check-owner-map.ts | isDesignStates && → !isDesignStates &&
it("GA33: Design state ids distinguish rows in the clone check so a new state can land alongside another flow", () => {
  const states = (prefix: string) => {
    const rows = Array.from(
      { length: 16 },
      (_, index) => `{ id: "${prefix}-${index}", label: "Ready", shows: "ready" },`,
    );
    return `export default { title: "Flow", area: "Settings", states: [${rows.join("\n")}] };`;
  };
  const addresses = "apps/web/src/design/addresses.states.ts";
  const team = "apps/web/src/design/team.states.ts";
  const sources = new Map([
    [addresses, states("address")],
    [team, states("person")],
  ]);
  expect(checkOwnerMap(inspectOwnerMap([], sources, []), empty, empty)).toEqual([]);

  sources.set(team, states("address"));
  expect(checkOwnerMap(inspectOwnerMap([], sources, []), empty, empty)).toEqual([
    expect.stringContaining("Cross-file clone"),
  ]);
});

// witness: scripts/check-owner-map.ts | if (finding.count > countFor(baseline[kind], key)) → if (finding.count >= countFor(baseline[kind], key))
it("GA27: A ledgered clone keeps its allowance when one copy moves to another file", () => {
  const inspected = inspectOwnerMap([], copy, []);
  const approved = baselineOf(inspected);
  expect(Object.keys(approved.clones).length).toBeGreaterThan(0);
  expect(checkOwnerMap(inspected, approved, approved)).toEqual([]);

  const moved = new Map(copy);
  moved.delete(place);
  moved.set(
    "apps/web/src/moved.ts",
    `prefix.stageLabel();\n${copy.get(place)}\nsuffix.stageDone();`,
  );
  expect(checkOwnerMap(inspectOwnerMap([], moved, []), approved, approved)).toEqual([]);
});

// witness: scripts/check-owner-map.ts | if (limit > countFor(previous[kind], key)) additions.push(key); → if (Object.hasOwn(previous[kind], key) && limit > countFor(previous[kind], key)) additions.push(key);
it("GA28: Adding allowances for new duplicate exports or clones is refused", () => {
  const sources = new Map([...copy].map(([path, source]) => [path, releaseTarget + source]));
  const inspected = inspectOwnerMap([], sources, []);
  expect(checkOwnerMap(inspected, baselineOf(inspected), empty)).toEqual([
    expect.stringContaining("exports baseline grew"),
    expect.stringContaining("clones baseline grew"),
  ]);
});

// witness: scripts/check-owner-map.ts | if (exports === undefined) { → if (exports === undefined && row.owner.length > 1) {
it("GA29: A map row pointing to a missing owner path or export is refused", () => {
  const rows: OwnerRow[] = [
    { concept: "release target", owner: [place], answer: ["rollBackTarget"], derive: [] },
    {
      concept: "settings readers",
      owner: [project],
      answer: ["Scope.settingsReadHost"],
      derive: ["makeReadHosts"],
      inputs: { reader: place, fields: ["Settings.readHost"] },
    },
  ];
  const sources = new Map([[project, "export interface Scope { settingsReadHost: () => void; }"]]);
  expect(checkOwnerMap(inspectOwnerMap(rows, sources, []), empty, empty)).toEqual([
    `release target: missing owner ${place}`,
    `settings readers: input reader ${place} is not one of its owners`,
    `settings readers: makeReadHosts is missing from exports of ${project}`,
  ]);
});

// witness: oxlint-plugin-t3code/ownerMap.ts |     inputs: { reader: `${RUNTIME}/teamRoles.ts`, fields: ["ClientUser.roleCode"] }, →
it("GA36: Every fact that was computed apart in several places names its raw inputs and their one reader; breaks: a duplicated fact loses its inputs and a copy under a new name passes the gate", () => {
  const facts = [
    "addresses and place names",
    "work state words",
    "release failure",
    "Stage standing",
    "version labels",
    "Mate status",
    "waiting for you",
    "role answers",
    "crew run standing",
    "spend",
  ];
  const guarded = OWNER_MAP.filter(
    (row) =>
      row.inputs !== undefined &&
      row.owner.includes(row.inputs.reader) &&
      [...(row.inputs.families ?? []), ...(row.inputs.fields ?? [])].length > 0,
  ).map((row) => row.concept);
  expect(facts.filter((fact) => !guarded.includes(fact))).toEqual([]);
});
