import { parseFindingMessage, type ExceptionEntry } from "@t3tools/oxlint-plugin-t3code/exceptions";
import { createOwnerMapRule } from "@t3tools/oxlint-plugin-t3code/rules/owner-map";
import { parseSync, visitorKeys } from "oxc-parser";
import { expect, it } from "vite-plus/test";

const webPath = "apps/web/src/components/ReleaseCard.tsx";
const releaseCode = `
  import type { Release as ReleaseRecord } from "@t3tools/shared/hqRelease";
  import { releaseFailureOf as computeFailure } from "@t3tools/client-runtime/zerops/releases";
  function releaseFailure() { return releaseFailureOf(release); }
  const mayRollBack = release.rollBack;
`;
const statusCode = `const label = <span>{"Plan " + "Ready"}</span>;`;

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

// witness: oxlint-plugin-t3code/rules/owner-map.ts | const row = derivations.get(name.name) ?? answers.get(name.name); → const row = answers.get(name.name);
it("GA22: A client that repeats a mapped verdict gets the owner and answer in the lint finding", () => {
  const reports = findings(webPath, releaseCode + statusCode);
  expect(reports.map((report) => report?.kind)).toEqual([
    "wire-type",
    "derive-use",
    "derive-define",
    "derive-use",
    "wire-field",
    "word",
  ]);
  for (const report of reports.slice(0, -1)) {
    expect(report?.summary).toContain("release failure");
    expect(report?.summary).toContain("projectFlow");
  }
  expect(reports.at(-1)?.summary).toContain("thread status");
  expect(reports.at(-1)?.summary).toContain("resolveThreadStatus");
  expect(
    findings(webPath, `const crewRunStanding = () => null;`).map((report) => report?.kind),
  ).toEqual(["derive-define"]);
});

// witness: oxlint-plugin-t3code/rules/owner-map.ts | if (path === undefined || FIXTURE.test(path)) return {}; → if (path === undefined) return {};
it("GA23: The owner map guard permits an owner's derivation, a data-layer field read, and synthetic test and design inputs", () => {
  expect(
    findings("packages/client-runtime/src/data/projections/projectFlow.ts", releaseCode),
  ).toEqual([]);
  expect(
    findings("packages/client-runtime/src/data/adapters/releases.ts", "release.rollBack;"),
  ).toEqual([]);
  expect(findings("packages/shared/src/threadStatus.ts", statusCode)).toEqual([]);
  expect(
    findings("apps/web/src/components/ReleaseCard.test.tsx", releaseCode + statusCode),
  ).toEqual([]);
  expect(findings("apps/web/src/design/releases.states.tsx", releaseCode + statusCode)).toEqual([]);
});

// witness: oxlint-plugin-t3code/rules/owner-map.ts | if (ledgered) remaining.set(key, count - 1); → if (ledgered) remaining.set(key, count);
it("GA24: A ledgered owner map finding covers one occurrence and cannot hide another occurrence in the same file", () => {
  const entry: ExceptionEntry = {
    path: webPath,
    kind: "derive-use",
    fingerprint: "call releaseFailureOf",
    owner: "release failure",
    reason: "The existing caller reads the release facts directly",
    expires: "never",
  };
  const source = "releaseFailureOf(release);";
  expect(findings(webPath, source, [entry])).toEqual([]);
  expect(findings(webPath, `${source}\n${source}`, [entry])).toMatchObject([
    { kind: "derive-use", fingerprint: entry.fingerprint, ledgered: false },
  ]);
});
