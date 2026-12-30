// @effect-diagnostics nodeBuiltinImport:off -- A temporary directory holds the kept inspections.
import {
  OWNER_MAP,
  type FreeName,
  type ObjectRow,
  type OwnerRow,
} from "@t3tools/oxlint-plugin-t3code/ownerMap";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { parseSync, type Expression, type TSType, type TSSignature } from "oxc-parser";
import { expect, it } from "vite-plus/test";
import {
  baselineOf,
  checkOwnerMap,
  checkDoors,
  checkRawReads,
  inspectOwnerMap,
  inspectRawReads,
  keptInspection,
  makeResolver,
} from "./check-owner-map.ts";
import { githubRatchetRevision, heldSteps, ratchetGrowsOf } from "./lib/github-ratchet.ts";

const place = "apps/web/src/place.ts";
const project = "packages/client-runtime/src/project.ts";
const empty = { exports: {}, clones: {}, hqReads: {} };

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
  expect(checkOwnerMap(inspectOwnerMap([], firstOwner, imported), empty)).toEqual([]);

  const duplicates = new Map(firstOwner).set(
    project,
    "export function rollBackTarget() { return 1; }",
  );
  expect(checkOwnerMap(inspectOwnerMap([], duplicates, imported), empty)).toEqual([
    `Duplicate export rollBackTarget in ${place}, ${project}`,
  ]);

  const shared: OwnerRow = {
    concept: "release target",
    owner: [place, project],
    answer: ["rollBackTarget"],
    derive: [],
  };
  expect(checkOwnerMap(inspectOwnerMap([shared], duplicates, imported), empty)).toEqual([]);
});

// witness: scripts/check-owner-map.ts | if (name === "Route" && fileRoutePath.test(path)) continue; → if (name === "Route") continue;
it("GA39: A page's route module may export `Route`, the name the router requires of every page, while any other client file exporting it is still a duplicate; breaks: a new page needs an allowance the gate refuses, or `Route` escapes the duplicate check outside the routes", () => {
  const route = "export const Route = createFileRoute()({});";
  const pages = new Map([
    ["apps/web/src/routes/_chat.group.$groupId.index.tsx", route],
    ["apps/web/src/routes/_chat.group.$groupId.board.tsx", route],
  ]);
  expect(checkOwnerMap(inspectOwnerMap([], pages, []), empty)).toEqual([]);

  const outside = new Map(pages).set("apps/web/src/routes/-door.ts", route).set(place, route);
  expect(checkOwnerMap(inspectOwnerMap([], outside, []), empty)).toEqual([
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
  expect(checkOwnerMap(inspectOwnerMap([], onlyImports, []), empty)).toEqual([]);
  const sources = new Map(
    [...onlyImports].map(([path, source]) => [path, source + copy.get(path)]),
  );
  expect(checkOwnerMap(inspectOwnerMap([], sources, []), empty)).toEqual([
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
  expect(checkOwnerMap(inspectOwnerMap([], sources, []), empty)).toEqual([]);

  sources.set(team, states("address"));
  expect(checkOwnerMap(inspectOwnerMap([], sources, []), empty)).toEqual([
    expect.stringContaining("Cross-file clone"),
  ]);
});

// witness: scripts/check-owner-map.ts | names.length === elements.length && names.length >= cloneTokens / 4 → names.length >= cloneTokens / 4
it("GA-REGISTERS: Only a list made entirely of names can avoid a clone by renaming them", () => {
  const list = (prefix: string) =>
    `register([${Array.from({ length: 90 }, (_, index) => `${prefix}${index}`).join(", ")}]);`;
  const sources = new Map([
    [place, list("family")],
    [project, list("call")],
  ]);
  expect(checkOwnerMap(inspectOwnerMap([], sources, []), empty)).toEqual([]);

  sources.set(project, list("family"));
  expect(checkOwnerMap(inspectOwnerMap([], sources, []), empty)).toEqual([
    expect.stringContaining("Cross-file clone"),
  ]);

  const mixed = (prefix: string) => {
    const names = Array.from({ length: 38 }, (_, i) => `${prefix}${i}`);
    return `register([${names.join(", ")}, ${"read(), ".repeat(20)}]);`;
  };
  sources.set(place, mixed("family"));
  for (const prefix of ["family", "call"]) {
    sources.set(project, mixed(prefix));
    expect(checkOwnerMap(inspectOwnerMap([], sources, []), empty)).toEqual([
      expect.stringContaining("Cross-file clone"),
    ]);
  }
});

// witness: scripts/check-owner-map.ts | if (finding.count > countFor(baseline[kind], key)) → if (finding.count >= countFor(baseline[kind], key))
it("GA27: A ledgered clone keeps its allowance when one copy moves to another file", () => {
  const inspected = inspectOwnerMap([], copy, []);
  const approved = baselineOf(inspected);
  expect(Object.keys(approved.clones).length).toBeGreaterThan(0);
  expect(checkOwnerMap(inspected, approved)).toEqual([]);

  const moved = new Map(copy);
  moved.delete(place);
  moved.set(
    "apps/web/src/moved.ts",
    `prefix.stageLabel();\n${copy.get(place)}\nsuffix.stageDone();`,
  );
  expect(checkOwnerMap(inspectOwnerMap([], moved, []), approved)).toEqual([]);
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
  expect(checkOwnerMap(inspectOwnerMap(rows, sources, []), empty)).toEqual([
    `release target: missing owner ${place}`,
    `settings readers: input reader ${place} is not one of its owners`,
    `settings readers: makeReadHosts is missing from exports of ${project}`,
  ]);
});

// witness: oxlint-plugin-t3code/ownerMap.ts |       fields: ["CrewDigest.waits", "CrewDigest.attention", "CrewDigest.readyTasks"], →       fields: [],
it("GA36: Every fact that was computed apart in several places names its raw inputs and their one reader; breaks: a duplicated fact loses its inputs and a copy under a new name passes the gate", () => {
  const facts = [
    "addresses and place names",
    "work state words",
    "release failure",
    "Stage standing",
    "version labels",
    "waiting for you",
    "crew run standing",
  ];
  const guarded = new Set(
    OWNER_MAP.filter(
      (row) =>
        row.inputs !== undefined &&
        row.owner.includes(row.inputs.reader) &&
        [...(row.inputs.families ?? []), ...(row.inputs.fields ?? [])].length > 0,
    ).map((row) => row.concept),
  );
  expect(facts.filter((fact) => !guarded.has(fact))).toEqual([]);
});

/** The fields each named type or schema of the client and its packages declares, by its name. */
function declaredFields(names: ReadonlySet<string>) {
  type Declared = { readonly type?: TSType; readonly members?: ReadonlyArray<TSSignature> } & {
    readonly parents?: ReadonlyArray<string>;
    readonly schema?: Expression;
  };
  const root = NodePath.resolve(import.meta.dirname, "..");
  const files = ["packages/*/src/**/*.ts", "apps/web/src/**/*.ts"]
    .flatMap((glob) => NodeFS.globSync(glob, { cwd: root }))
    .filter((path) => !/\.(?:unit\.)?test\.ts$/u.test(path));
  const sources = files.map((path) => [
    path,
    NodeFS.readFileSync(NodePath.join(root, path), "utf8"),
  ]);
  const read = new Map<string, ReadonlyArray<Declared>>();
  const declarations = (name: string): ReadonlyArray<Declared> => {
    const known = read.get(name);
    if (known !== undefined) return known;
    const declares = new RegExp(`(?:interface|type|const) ${name}\\b`, "u");
    const found = sources.flatMap(([path, source]): ReadonlyArray<Declared> => {
      if (!declares.test(source!)) return [];
      return parseSync(path!, source!).program.body.flatMap(
        (statement): ReadonlyArray<Declared> => {
          const node =
            statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
          if (node?.type === "TSInterfaceDeclaration" && node.id.name === name)
            return [
              {
                members: node.body.body,
                parents: node.extends.flatMap(({ expression }) =>
                  expression.type === "Identifier" ? [expression.name] : [],
                ),
              },
            ];
          if (node?.type === "TSTypeAliasDeclaration" && node.id.name === name)
            return [{ type: node.typeAnnotation }];
          if (node?.type !== "VariableDeclaration") return [];
          return node.declarations.flatMap(({ id, init }) =>
            id.type === "Identifier" && id.name === name && init !== null ? [{ schema: init }] : [],
          );
        },
      );
    });
    read.set(name, found);
    return found;
  };
  const membersOf = (members: ReadonlyArray<TSSignature>) =>
    members.flatMap((member) =>
      member.type === "TSPropertySignature" && member.key.type === "Identifier"
        ? [member.key.name]
        : [],
    );
  const seen = new Set<string>();
  const fieldsOf = (name: string): ReadonlyArray<string> => {
    if (seen.has(name)) return [];
    seen.add(name);
    return declarations(name).flatMap(({ members = [], parents = [], type, schema }) => [
      ...membersOf(members),
      ...parents.flatMap(fieldsOf),
      ...(type === undefined ? [] : typeFields(type)),
      ...(schema === undefined ? [] : schemaFields(schema)),
    ]);
  };
  const typeFields = (type: TSType): ReadonlyArray<string> => {
    switch (type.type) {
      case "TSTypeLiteral":
        return membersOf(type.members);
      case "TSUnionType":
      case "TSIntersectionType":
        return type.types.flatMap(typeFields);
      case "TSLiteralType":
        return type.literal.type === "Literal" ? [String(type.literal.value)] : [];
      case "TSTypeQuery": {
        // `typeof HqChange.Type`: the schema of that name.
        const name = /^\w+/u.exec(sourceOf(type))?.[0];
        return name === undefined ? [] : fieldsOf(name);
      }
      case "TSTypeReference": {
        const params = type.typeArguments?.params ?? [];
        if (type.typeName.type !== "Identifier") return [];
        // A picked field is named in the pick; what is left of a type keeps the type's own.
        if (type.typeName.name === "Pick") return params.slice(1).flatMap(typeFields);
        if (["Omit", "Readonly", "Partial"].includes(type.typeName.name))
          return params.slice(0, 1).flatMap(typeFields);
        return fieldsOf(type.typeName.name);
      }
      default:
        return [];
    }
  };
  const sourceOf = (type: Extract<TSType, { type: "TSTypeQuery" }>) => {
    let name = type.exprName;
    while (name.type === "TSQualifiedName") name = name.left;
    return name.type === "Identifier" ? name.name : "";
  };
  const schemaFields = (node: Expression): ReadonlyArray<string> => {
    switch (node.type) {
      case "Identifier":
        return fieldsOf(node.name);
      case "MemberExpression":
        return schemaFields(node.object);
      case "ObjectExpression":
        return node.properties.flatMap((property) =>
          property.type === "SpreadElement"
            ? schemaFields(property.argument)
            : property.key.type === "Identifier"
              ? [property.key.name]
              : [],
        );
      case "CallExpression":
        // `Schema.Struct({…})` by its fields, `HqChangeRecord.pipe(…)` by what it pipes.
        return [node.callee, ...node.arguments.slice(0, 1)].flatMap((part) =>
          part.type === "SpreadElement" ? [] : schemaFields(part),
        );
      default:
        return [];
    }
  };
  return new Map(
    [...names].map((name) => {
      seen.clear();
      return [name, new Set(fieldsOf(name))];
    }),
  );
}

// witness: oxlint-plugin-t3code/ownerMap.ts |       fields: ["CrewDigest.waits", →       fields: ["CrewDigest.needsYou", "CrewDigest.waits",
it("GA-FIELDEXISTS: Every raw field the map guards is a field its type has; breaks: a field renamed or never there leaves its fact unguarded while the map says it is", () => {
  const guarded = OWNER_MAP.flatMap((row) => row.inputs?.fields ?? []).filter((field) =>
    /^[A-Z]/u.test(field),
  );
  const typeOf = (field: string) => field.slice(0, field.indexOf("."));
  const fields = declaredFields(new Set(guarded.map(typeOf)));
  expect(guarded).toContain("CrewDigest.waits");
  expect(
    guarded.filter(
      (field) => fields.get(typeOf(field))?.has(field.slice(field.indexOf(".") + 1)) !== true,
    ),
  ).toEqual([]);
});

const wire = [
  "packages/contracts/src/mate.ts",
  `import * as Schema from "effect/Schema";
export const MateRow = Schema.Struct({ id: Schema.String });
export type MateRow = typeof MateRow.Type;`,
] as const;
const store = [
  "packages/client-runtime/src/data/hqAtoms.ts",
  `import type { MateRow } from "../../../contracts/src/mate.ts";
export const hqMateVersionsAtom = { rows: [] as MateRow[] };`,
] as const;
const sessionModule = [
  "apps/web/src/zerops/accountData.ts",
  `import { hqMateVersionsAtom } from "../../../../packages/client-runtime/src/data/hqAtoms.ts";
export function useAccountOrgId() { return hqMateVersionsAtom.rows[0]?.id; }
export function useProjectServices() { return hqMateVersionsAtom.rows; }`,
] as const;
const rawObjects: ReadonlyArray<ObjectRow> = [
  {
    object: "project",
    directory: "packages/client-runtime/src/data/projections/project",
    families: [],
  },
];
const rawFree: ReadonlyArray<FreeName> = [
  { kind: "session", module: sessionModule[0], names: ["useAccountOrgId"] },
];
const toStore = "../../../../packages/client-runtime/src/data/hqAtoms.ts";
const rawReadsOf = (
  files: ReadonlyArray<readonly [string, string]>,
  free = rawFree,
  owners: ReadonlyArray<Pick<OwnerRow, "owner" | "answer">> = [],
) => {
  const sources = new Map([wire, store, sessionModule, ...files]);
  return inspectRawReads(
    rawObjects,
    free,
    sources,
    makeResolver((path) => sources.has(path), new Map()),
    owners,
  );
};

// witness: scripts/check-owner-map.ts | if (allowed !== undefined && total <= allowed) continue; → if (allowed !== undefined) continue;
it("GA41: A raw name's count in UI files may not rise against the base; breaks: an old file adds one more read of a raw atom, or a file split counts as a rise", () => {
  const versions = "apps/web/src/components/MateVersions.tsx";
  const one = `import { hqMateVersionsAtom } from "${toStore}";
export function MateVersions() { return <p>{hqMateVersionsAtom.rows.length}</p>; }`;
  const base = { hqMateVersionsAtom: 1 };
  const today = rawReadsOf([[versions, one]]);
  expect(checkRawReads(today, base)).toEqual([]);

  const split = rawReadsOf([
    [
      versions,
      `import { Count } from "./Count.tsx";\nexport function MateVersions() { return <Count />; }`,
    ],
    ["apps/web/src/components/Count.tsx", one.replace("function MateVersions", "function Count")],
  ]);
  expect(checkRawReads(split, base)).toEqual([]);

  const more = rawReadsOf([
    [
      versions,
      one.replace(
        "{hqMateVersionsAtom.rows.length}",
        "{hqMateVersionsAtom.rows.length}{hqMateVersionsAtom.rows[0]?.id}",
      ),
    ],
  ]);
  expect(checkRawReads(more, base)).toHaveLength(1);
});

// witness: scripts/check-owner-map.ts | const allowed = Object.hasOwn(base, name) ? base[name]! : undefined; → const allowed = Object.hasOwn(base, name) ? base[name]! : Infinity;
it("GA42: A raw name the base does not hold is refused; breaks: a new component imports a wire type and passes", () => {
  const card = "apps/web/src/components/MateCard.tsx";
  const reads = rawReadsOf([
    [
      card,
      `import type { MateRow } from "../../../../packages/contracts/src/mate.ts";
export function MateCard({ mate }: { mate: MateRow }) { return <p>{mate.id}</p>; }`,
    ],
  ]);
  expect(checkRawReads(reads, {})).toHaveLength(1);
});

// witness: scripts/check-owner-map.ts | if (key === "typeAnnotation") return false; → if (key === "typeAnnotation") return true;
it("GA49: A top-level binding's type annotation names the types it holds, never bindings it declares, so a plain type another binding's annotation names stays plain; breaks: a type turns raw the moment a raw value's annotation names it, and every surface that draws it is refused as a new raw read", () => {
  const stop = "packages/client-runtime/src/zerops/stop.ts";
  const card = "apps/web/src/components/StopCard.tsx";
  const reads = rawReadsOf([
    [
      stop,
      `import type { MateRow } from "../../../contracts/src/mate.ts";
export interface Stop { readonly word: string }
export const STOP_OF: Record<MateRow["id"], Stop> = {};`,
    ],
    [
      card,
      `import type { Stop } from "../../../../packages/client-runtime/src/zerops/stop.ts";
export function StopCard({ stop }: { stop: Stop }) { return <p>{stop.word}</p>; }`,
    ],
  ]);
  expect(reads.counts.get("Stop")).toBeUndefined();
});

// witness: scripts/check-owner-map.ts | facts.jsx || → false ||
it("GA43: A file that contains JSX is a UI file wherever it is; breaks: a component outside the web's screen folders reads raw data unseen", () => {
  const read = (from: string) =>
    `import { hqMateVersionsAtom } from "${"../".repeat(from.split("/").length - 1)}packages/client-runtime/src/data/hqAtoms.ts";`;
  const files = [
    "packages/client-runtime/src/zerops/MateBadge.tsx",
    "apps/web/src/zerops/MateBadge.tsx",
    "apps/web/src/zerops/mateRows.ts",
    "packages/client-runtime/src/zerops/mateRows.ts",
  ];
  const reads = rawReadsOf([
    [
      files[0]!,
      `${read(files[0]!)}\nexport const MateBadge = () => <b>{hqMateVersionsAtom.rows.length}</b>;`,
    ],
    [
      files[1]!,
      `${read(files[1]!)}\nexport const MateBadge = () => <b>{hqMateVersionsAtom.rows.length}</b>;`,
    ],
    [files[2]!, `${read(files[2]!)}\nexport const mateRows = () => hqMateVersionsAtom.rows;`],
    [files[3]!, `${read(files[3]!)}\nexport const mateRows = () => hqMateVersionsAtom.rows;`],
  ]);
  expect([...(reads.uses.get("hqMateVersionsAtom")?.keys() ?? [])].sort()).toEqual(
    files.slice(0, 2).sort(),
  );
});

// witness: scripts/check-owner-map.ts | if (doors.has(path) || freeNames.get(path)?.has(name) === true) return false; → if (doors.has(path) || freeNames.has(path)) return false;
it("GA44: Of the session's and the verbs' modules only the named exports are free; breaks: a session module's data hook passes as free, or a free name that is no export hides a typo", () => {
  const services = "apps/web/src/components/Services.tsx";
  const reads = rawReadsOf([
    [
      services,
      `import { useAccountOrgId, useProjectServices } from "../zerops/accountData.ts";
export function Services() { return <p>{useAccountOrgId()}{useProjectServices().length}</p>; }`,
    ],
  ]);
  expect([...reads.counts]).toEqual([["useProjectServices", 1]]);
  expect(
    rawReadsOf([], [{ kind: "verb", module: sessionModule[0], names: ["useOpenMate"] }]).problems,
  ).toHaveLength(1);
});

// witness: scripts/check-owner-map.ts | if (ownerAnswers.get(path)?.has(name) === true) return false; → if (ownerAnswers.get(path)?.has(name) === false) return false;
it("GA48: A declared owner's answers are no raw names and its own files are no UI files; breaks: an owner row the map declares is refused as a new raw name, or the owner's reads of its inputs count against the surfaces", () => {
  const owner = "apps/web/src/components/mateLine.ts";
  const files = [
    [
      owner,
      `import { hqMateVersionsAtom } from "${toStore}";
export function useMateLine() { return hqMateVersionsAtom.rows.length; }`,
    ],
    [
      "apps/web/src/components/MateLine.tsx",
      `import { useMateLine } from "./mateLine.ts";
export function MateLine() { return <p>{useMateLine()}</p>; }`,
    ],
  ] as const;
  expect([...rawReadsOf(files).counts]).toEqual([
    ["hqMateVersionsAtom", 1],
    ["useMateLine", 1],
  ]);
  expect([
    ...rawReadsOf(files, rawFree, [{ owner: [owner], answer: ["useMateLine"] }]).counts,
  ]).toEqual([]);
});

// witness: scripts/check-owner-map.ts | if (typeDeclarations.has(declaration.type)) continue; → if (declaration.type !== "VariableDeclaration") continue;
it("GA47: A door exports only projections and interfaces; breaks: a door hands surfaces a helper to work an answer out again", () => {
  const door = `${rawObjects[0]!.directory}/index.ts`;
  const answers = `import type { Projection } from "../../store.ts";
export interface ProjectKey { readonly appId: string }
export type RepositoryRole = "setup" | "project";
export const projectRepositories: Projection<ProjectKey, number> = { name: "r", derive: () => 1, equals: Object.is, keyOf: String };`;
  expect(checkDoors(rawObjects, new Map([[door, answers]]))).toEqual([]);
  expect(
    checkDoors(
      rawObjects,
      new Map([[door, `${answers}\nexport function shownOf(repos: string[]) { return repos; }`]]),
    ),
  ).toHaveLength(1);
});

// witness: scripts/lib/github-ratchet.ts | const commits = approved.toReversed(); → const commits = approved.slice(0, 1);
it("GA-HELDSTEPS: A count only CI checks may not grow on the push before nor on the last green commit, and each approved growth between them passes on its own; breaks: two approved growths since the last green commit keep main red until someone removes one", () => {
  expect(
    heldSteps([
      { base: "previous", approved: [] },
      { base: "green", approved: ["second", "first"] },
    ]),
  ).toEqual([
    ["previous", "HEAD"],
    ["green", "first^"],
    ["first", "second^"],
    ["second", "HEAD"],
  ]);
});

// witness: scripts/lib/github-ratchet.ts | const match = /^(\S+) - \S/u.exec(value.trim()); → const match = /^(\S+)/u.exec(value.trim());
it("GA62: A Ratchet-grows trailer lets grow only the ledger or check it names, and only with a reason; breaks: a bare trailer or a misspelt one lets any ledger grow unexplained", () => {
  expect(
    ratchetGrowsOf([
      "scripts/check-owner-map.ts - the old Board restored",
      "scripts/check-guard-exceptions.ts",
      "scripts/check-guard-exceptions.ts -",
    ]),
  ).toEqual(["scripts/check-owner-map.ts"]);
});

// witness: scripts/check-owner-map.ts | if (doorOnly.some((entry) => path === entry || path.startsWith(`${entry}/`))) → if (false)
it("GA-DOOR-ONLY: A raw name in a door-only surface is refused whatever the base holds; breaks: a listed sheet imports a raw atom the base already counts and passes", () => {
  const sheet = "apps/web/src/components/ChangeSheet.tsx";
  const reads = rawReadsOf([
    [
      sheet,
      `import { hqMateVersionsAtom } from "${toStore}";
export function ChangeSheet() { return <p>{hqMateVersionsAtom.rows.length}</p>; }`,
    ],
  ]);
  const base = { hqMateVersionsAtom: 5 };
  expect(checkRawReads(reads, base)).toEqual([]);
  expect(checkRawReads(reads, base, ["apps/web/src/components"])).toHaveLength(1);
  expect(checkRawReads(reads, base, [sheet])).toHaveLength(1);
  expect(checkRawReads(reads, base, ["apps/web/src/components/Change"])).toEqual([]);
});

// witness: scripts/lib/github-ratchet.ts | const revision = merged ? parents[0] : (pull?.base.sha ?? event.before); → const revision = pull?.base.sha ?? event.before;
it("GA-MERGED-INTO: A pull request is held to the main its merge commit merges it into, not to main as it stood when it opened; breaks: what others merged since counts as the pull request's own growth and holds it for good", () => {
  const [opened, main, head, before] = ["a", "b", "c", "d"].map((digit) => digit.repeat(40));
  const pull = { pull_request: { base: { sha: opened! }, head: { sha: head! } } };
  expect(githubRatchetRevision(pull, "origin/main", [main!, head!])).toBe(main);
  expect(githubRatchetRevision(pull, "origin/main", [before!])).toBe(opened);
  expect(githubRatchetRevision({ before: before! }, "origin/main", [main!, head!])).toBe(before);
});

// witness: scripts/check-owner-map.ts | if (init !== undefined && /\bmethod\b/u.test(source.slice(init.start, init.end))) return; → if (init !== undefined) return;
it("GA-HQ-READS: One more question the client asks HQ beside its stream is refused, a write is not; breaks: a part of a page asks HQ by itself and every opening waits for it", () => {
  const client = "packages/client-runtime/src/zerops/hq/client.ts";
  const asks = (...calls: ReadonlyArray<string>) =>
    inspectOwnerMap([], new Map([[client, calls.join("\n")]]), []);
  const base = baselineOf(asks("authorized(`/orgs/${org}/board`);"));
  const board = "authorized(`/orgs/${id}/board`);";
  expect(checkOwnerMap(asks(board), base)).toEqual([]);
  expect(checkOwnerMap(asks(board, 'authorized("/orgs", { method: "POST" });'), base)).toEqual([]);
  expect(checkOwnerMap(asks(board, 'authorized("/people", { signal });'), base)).toHaveLength(1);
  expect(checkOwnerMap(asks(board, board), base)).toHaveLength(1);
});

// witness: scripts/check-owner-map.ts | const path = named.split("?")[0]!; → const path = named;
it("GA-HQ-READ-PATH: A question the client asks HQ is named by its method and path, whatever its query, and an address no path can be read from keeps its whole text; breaks: one more filter of a page HQ already answers is refused as a new question, or two addresses unlike each other count as one", () => {
  const client = "packages/client-runtime/src/zerops/hq/client.ts";
  const asks = (...calls: ReadonlyArray<string>) =>
    inspectOwnerMap([], new Map([[client, calls.join("\n")]]), []);
  const before =
    'authorized(before === null ? "/api/activity" : `/api/activity?before=${encodeURIComponent(before)}`);';
  const now = 'authorized(query === "" ? "/api/activity" : `/api/activity?${query}`);';
  const base = baselineOf(asks(before));
  expect(Object.keys(base.hqReads)).toEqual([`${client} GET /api/activity`]);
  expect(checkOwnerMap(asks(now), base)).toEqual([]);
  expect(checkOwnerMap(asks("authorized(`/api/activity?${query}`);"), base)).toEqual([]);
  expect(checkOwnerMap(asks(now, 'authorized("/api/activity?by=people");'), base)).toHaveLength(1);
  expect(
    checkOwnerMap(asks('authorized(people ? "/api/activity" : "/api/people");'), base),
  ).toEqual([expect.stringContaining('GET people ? "/api/activity" : "/api/people",')]);
  const named = baselineOf(asks("authorized(`/api/${activity}`);"));
  expect(
    checkOwnerMap(asks("authorized(people ? `/api/${people}` : `/api/${activity}`);"), named),
  ).toHaveLength(1);
  const held = baselineOf(asks("authorized(`${changes}?by=people`);"));
  expect(Object.keys(held.hqReads)).toEqual([`${client} GET {}?by=people`]);
  expect(checkOwnerMap(asks("authorized(`${mates}?by=mate`);"), held)).toHaveLength(1);
});

// witness: scripts/check-owner-map.ts | finding.count === 1 && askedByASheet.has(key) → finding.count === 1
it("GA-HQ-SHEET-READ: The one question a press's sheet asks HQ, a rollback's plan, passes by its name, once; breaks: its exception lets any page ask HQ beside its stream", () => {
  const client = "packages/client-runtime/src/zerops/hq/client.ts";
  const asks = (...calls: ReadonlyArray<string>) =>
    inspectOwnerMap([], new Map([[client, calls.join("\n")]]), []);
  const base = baselineOf(asks());
  const plan = "authorized(`${releases}/${tag}/rollback`, { signal });";
  expect(checkOwnerMap(asks(plan), base)).toEqual([]);
  expect(checkOwnerMap(asks(plan, plan), base)).toHaveLength(1);
  expect(checkOwnerMap(asks("authorized(`${releases}/${tag}/plan`);"), base)).toHaveLength(1);
});

// witness: scripts/check-owner-map.ts | hash.update(JSON.stringify([name, Buffer.byteLength(text)])).update(text); → hash.update(name);
it("GA-OWNER-KEPT: A kept inspection answers only for the same files with the same text, and one that cannot be read is made again; breaks: a duplicate added to a file inspected before passes with the file's old findings", () => {
  const directory = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "owner-map-"));
  const duplicates = (text: string) => {
    const sources = new Map([
      [place, releaseTarget],
      [project, text],
    ]);
    return [
      ...keptInspection(directory, sources, () => inspectOwnerMap([], sources, [])).exports.keys(),
    ];
  };
  try {
    expect(duplicates("export const other = 1;")).toEqual([]);
    expect(duplicates(releaseTarget)).toEqual(["rollBackTarget"]);
    expect(duplicates("export const other = 1;")).toEqual([]);
    const kept = NodeFS.readdirSync(directory);
    expect(kept).toHaveLength(2);
    for (const name of kept) NodeFS.writeFileSync(NodePath.join(directory, name), "cut");
    expect(duplicates(releaseTarget)).toEqual(["rollBackTarget"]);
  } finally {
    NodeFS.rmSync(directory, { recursive: true, force: true });
  }
});
