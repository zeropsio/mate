#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- Runs by hand and in its workflow, outside Effect.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

import { HostProcessArchitecture, HostProcessPlatform } from "@t3tools/shared/hostProcess";
import * as Effect from "effect/Effect";

import manifest from "../src/provider/model-manifest.json" with { type: "json" };
import { type Answer, askProgram } from "./tryAgents/questions.ts";
import type { AgentProgram } from "./tryAgents/scriptedModel.ts";

const PACKAGES = { claude: "@anthropic-ai/claude-code", codex: "@openai/codex" } as const;
const NAMES = { claude: "Claude Code", codex: "Codex" } as const;
const DOWNLOAD_TRIES = 3;
const PLATFORM = Effect.runSync(HostProcessPlatform);
const ARCHITECTURE = Effect.runSync(HostProcessArchitecture);

interface Tried {
  readonly version: string;
  readonly answers: ReadonlyArray<Answer>;
}

/** What is said of a package that no longer holds the file this check starts. */
const NO_PROGRAM: Answer = {
  question: "program file",
  expected: "The npm package for this system holds the program's file.",
  came: "no such file",
  seconds: 0,
};

/** The program's own file: its npm launcher is a Node script, and a Mate starts the file itself. */
const binaryIn = (folder: string, program: AgentProgram): string | undefined => {
  const own = NodePath.join(
    folder,
    `node_modules/${PACKAGES[program]}-${PLATFORM}-${ARCHITECTURE}`,
  );
  const pattern = program === "claude" ? "claude" : "vendor/*/{bin,codex}/codex";
  const [found] = NodeFS.globSync(pattern, { cwd: own });
  return found === undefined ? undefined : NodePath.join(own, found);
};

/** Undefined when npm gave the version none of the times it was asked. */
const download = (program: AgentProgram, version: string, folder: string) => {
  NodeFS.mkdirSync(folder, { recursive: true });
  for (let attempt = 1; attempt <= DOWNLOAD_TRIES; attempt += 1) {
    const npm = NodeChildProcess.spawnSync(
      "npm",
      [
        "install",
        "--prefix",
        folder,
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        `${PACKAGES[program]}@${version}`,
      ],
      { encoding: "utf8", timeout: 180_000 },
    );
    if (npm.status === 0) {
      const installed = JSON.parse(
        NodeFS.readFileSync(
          NodePath.join(folder, "node_modules", PACKAGES[program], "package.json"),
          "utf8",
        ),
      ) as { readonly version: string };
      return installed.version;
    }
    console.log(`Download ${attempt} of ${NAMES[program]} ${version} failed: ${npm.stderr}`);
  }
  return undefined;
};

const print = (program: AgentProgram, { version, answers }: Tried, role: "named" | "newest") => {
  const which = role === "named" ? "named by our release" : "the newest";
  console.log(`\n${NAMES[program]} ${version}, ${which}`);
  for (const { question, came, expected, seconds } of answers) {
    console.log(`  ${came === undefined ? "ok " : "RED"} ${seconds.toFixed(1)} s  ${question}`);
    if (came !== undefined) console.log(`      expected: ${expected}\n      came: ${came}`);
  }
};

const redOf = (tried: Tried | undefined, question: string) =>
  tried?.answers.find((answer) => answer.question === question)?.came !== undefined;

/** Whose change a red is, as far as the two versions tell. */
const whose = (question: string, named: Tried, newest: Tried): string => {
  if (named.version === newest.version) return "Our release names this same version.";
  if (!redOf(named, question)) return `${named.version}, which our release names, is as expected.`;
  return redOf(newest, question)
    ? `Both ${named.version}, which our release names, and ${newest.version} fail, which points at our own code.`
    : `Only ${named.version}, which our release names, fails; ${newest.version} is as expected.`;
};

const reportOf = (program: AgentProgram, named: Tried, newest: Tried): ReadonlyArray<string> =>
  [newest, ...(named.version === newest.version ? [] : [named])].flatMap((tried) =>
    tried.answers.flatMap(({ question, expected, came }) =>
      came === undefined || (tried === named && redOf(newest, question))
        ? []
        : [
            `**${NAMES[program]} ${tried.version}: ${question}**`,
            `- Expected: ${expected}`,
            `- Came: \`${came.replaceAll("`", "'")}\``,
            `- ${whose(question, named, newest)}`,
            "",
          ],
    ),
  );

const { values } = NodeUtil.parseArgs({
  options: {
    claude: { type: "string", default: "latest" },
    codex: { type: "string", default: "latest" },
  },
});

const shell = NodeOS.userInfo().shell ?? "none";
if (NodePath.basename(shell) !== "zsh") {
  throw new Error(`This account's shell is ${shell}, and a Mate's is zsh: set it with usermod.`);
}

const namedVersion = (driver: "claudeAgent" | "codex"): string => {
  const version = manifest.compatibility.find((each) => each.driver === driver)?.recommendedVersion;
  if (version === undefined) throw new Error(`model-manifest.json names no version of ${driver}.`);
  return version;
};
const namedVersions = { claude: namedVersion("claudeAgent"), codex: namedVersion("codex") };

// Codex refuses a home in the temporary folder, and an agent reads the rules of folders above it.
const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.homedir(), ".try-agents-"));
const report: Array<string> = [];
const untried: Array<string> = [];
try {
  for (const program of ["claude", "codex"] as const) {
    const run = async (version: string, role: "named" | "newest"): Promise<Tried | undefined> => {
      const folder = NodePath.join(root, program, role);
      const npm = NodePath.join(folder, "npm");
      const downloaded = download(program, version, npm);
      if (downloaded === undefined) {
        untried.push(`${NAMES[program]} ${version}`);
        return undefined;
      }
      const binaryPath = binaryIn(npm, program);
      const answers =
        binaryPath === undefined
          ? [NO_PROGRAM]
          : await Effect.runPromise(
              askProgram(program, binaryPath, NodePath.join(folder, "mates")),
            );
      const tried = { version: downloaded, answers };
      print(program, tried, role);
      return tried;
    };
    const named = await run(namedVersions[program], "named");
    const newest = await run(values[program], "newest");
    const one = newest ?? named;
    if (one !== undefined) report.push(...reportOf(program, named ?? one, one));
  }
} finally {
  NodeFS.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
}

for (const what of untried) {
  console.log(
    `::warning::${what} could not be tried: npm did not give it in ${DOWNLOAD_TRIES} tries.`,
  );
}
const result =
  report.length > 0 ? "failure" : untried.length > 0 ? "could not be tried" : "success";
console.log(`\n${result}`);
if (process.env.GITHUB_OUTPUT !== undefined) {
  NodeFS.appendFileSync(
    process.env.GITHUB_OUTPUT,
    `result=${result}\ndetails<<END-OF-DETAILS\n${report.join("\n")}\nEND-OF-DETAILS\n`,
  );
}
// The adapters keep timers of a server that runs on.
process.exit(result === "failure" ? 1 : 0);
