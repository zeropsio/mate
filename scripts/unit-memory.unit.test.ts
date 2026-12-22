// @effect-diagnostics nodeBuiltinImport:off -- the memory reads a repository in a temporary root.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { expect, it } from "vite-plus/test";
import { openUnitMemory, type UnitRunEvidence } from "./lib/unit-memory.ts";

const UNIT = "pkg/limit.unit.test.ts";
const OTHER = "pkg/other.unit.test.ts";

/** A repository of two units over one module, a recording, a listed directory and a lockfile. */
const repository = () => {
  const home = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "unit-memory-"));
  const root = NodePath.join(home, "repository");
  const write = (file: string, text: string) => {
    const path = NodePath.join(root, file);
    NodeFS.mkdirSync(NodePath.dirname(path), { recursive: true });
    NodeFS.writeFileSync(path, text);
  };
  write(UNIT, "limit");
  write(OTHER, "other");
  write("pkg/limit.ts", "env.MATE_TEST_LIMIT");
  write("pkg/recorded.json", "{}");
  write("pkg/listed/one.ts", "");
  write("vite.config.ts", "config");
  write("node_modules/.pnpm/lock.yaml", "lock");
  return {
    root,
    write,
    memory: () => openUnitMemory(root, NodePath.join(home, "memory")),
    remove: (file: string) => NodeFS.rmSync(NodePath.join(root, file)),
    end: () => NodeFS.rmSync(home, { recursive: true, force: true }),
  };
};
const ran = (changes: { status?: string; reads?: UnitRunEvidence["reads"] }): UnitRunEvidence => ({
  report: {
    testResults: [UNIT, OTHER].map((name) => ({
      name,
      status: "passed",
      message: "",
      assertionResults: [
        {
          title: "LM1",
          fullName: "LM1",
          status: name === UNIT ? (changes.status ?? "passed") : "passed",
          failureMessages: [],
          location: { line: 1 },
        },
      ],
    })),
  },
  loads: { [UNIT]: [UNIT, "pkg/limit.ts"], [OTHER]: [OTHER, "pkg/limit.ts"] },
  harness: ["vite.config.ts"],
  reads: changes.reads ?? [],
});
/** A run that started after every file the case wrote. */
const LATER = Number.MAX_SAFE_INTEGER;

// witness: scripts/lib/unit-memory.ts | [...loaded, ...harness].map( → [...loaded].map(
it("GA-UNITKEPT: A unit file that passed does not run again on this machine until something its run loaded, read or listed, the config, the installed lockfile, a file that could shadow an import or a variable its sources name changes, and an edit taken back brings the answer back; breaks: a gate passes a unit that is red on the content in front of it", () => {
  const { root, write, memory, remove, end } = repository();
  try {
    expect(memory().unanswered([UNIT])).toEqual([UNIT]);
    const through = [UNIT];
    const reads: UnitRunEvidence["reads"] = [
      { unit: UNIT, kind: "content", what: "pkg/recorded.json", through },
      { unit: UNIT, kind: "names", what: "pkg/listed", through },
      { unit: UNIT, kind: "stat", what: "pkg/absent.json", through },
    ];
    expect(memory().keep([ran({ reads })], LATER)).toEqual([UNIT, OTHER]);
    expect(memory().unanswered([UNIT, OTHER])).toEqual([]);
    for (const file of [
      UNIT,
      "pkg/limit.ts",
      "pkg/recorded.json",
      "pkg/listed/two.ts",
      "pkg/absent.json",
      "pkg/limit.js",
      "vite.config.ts",
      "node_modules/.pnpm/lock.yaml",
    ]) {
      const path = NodePath.join(root, file);
      const before = NodeFS.existsSync(path) ? NodeFS.readFileSync(path, "utf8") : undefined;
      write(file, "changed");
      expect(memory().unanswered([UNIT]), file).toEqual([UNIT]);
      if (before === undefined) remove(file);
      else write(file, before);
      expect(memory().unanswered([UNIT]), `${file} taken back`).toEqual([]);
    }
    process.env.MATE_TEST_LIMIT = "2";
    expect(memory().unanswered([UNIT])).toEqual([UNIT]);
  } finally {
    delete process.env.MATE_TEST_LIMIT;
    end();
  }
});

// witness: scripts/lib/unit-memory.ts | if (own.some(({ kind }) => kind === "unseen")) continue; → if (own.length < 0) continue;
it("GA-UNITUNKEPT: A red or skipped unit, one whose reads nobody saw, one that shares the module that made them, one that read a file outside the repository and one edited while it ran are not remembered; breaks: a green is kept for content no run proved", () => {
  const { memory, end } = repository();
  try {
    const kept = (changes: Parameters<typeof ran>[0], started = LATER) =>
      memory().keep([ran(changes)], started);
    expect(kept({ status: "failed" })).toEqual([OTHER]);
    expect(kept({ status: "skipped" })).toEqual([OTHER]);
    const started = { unit: UNIT, kind: "unseen", what: "git" } as const;
    expect(kept({ reads: [{ ...started, through: [UNIT] }] })).toEqual([OTHER]);
    expect(kept({ reads: [{ ...started, through: [UNIT, "pkg/limit.ts"] }] })).toEqual([]);
    expect(kept({ reads: [{ ...started, through: [] }] })).toEqual([]);
    const outside = {
      unit: UNIT,
      kind: "content",
      what: process.execPath,
      through: [UNIT],
    } as const;
    expect(kept({ reads: [outside] })).toEqual([OTHER]);
    expect(kept({}, 0)).toEqual([]);
  } finally {
    end();
  }
});
