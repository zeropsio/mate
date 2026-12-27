#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- Runs by hand and in its workflow, outside Effect.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeTimersPromises from "node:timers/promises";
import * as NodeUtil from "node:util";

import { HostProcessArchitecture, HostProcessPlatform } from "@t3tools/shared/hostProcess";
import * as Effect from "effect/Effect";

import manifest from "../src/provider/model-manifest.json" with { type: "json" };
import { type Answer, askProgram } from "./tryAgents/questions.ts";
import type { AgentProgram } from "./tryAgents/scriptedModel.ts";

const PACKAGES = { claude: "@anthropic-ai/claude-code", codex: "@openai/codex" } as const;
const NAMES = { claude: "Claude Code", codex: "Codex" } as const;
const ROLES = { named: "named by our release", newest: "the newest" } as const;
/** Before each try of a download, in ms. */
const DOWNLOAD_PAUSES = [0, 10_000, 60_000];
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

/** The package npm adds for this system, which holds the program itself. */
const systemPackage = (folder: string, program: AgentProgram) =>
  NodePath.join(folder, `node_modules/${PACKAGES[program]}-${PLATFORM}-${ARCHITECTURE}`);

/** The program's own file: its npm launcher is a Node script, and a Mate starts the file itself. */
const binaryIn = (folder: string, program: AgentProgram): string | undefined => {
  const own = systemPackage(folder, program);
  const pattern = program === "claude" ? "claude" : "vendor/*/{bin,codex}/codex";
  const [found] = NodeFS.globSync(pattern, { cwd: own });
  return found === undefined ? undefined : NodePath.join(own, found);
};

/** The version npm gave, or undefined when it gave none in any try. */
const download = async (program: AgentProgram, version: string, folder: string) => {
  NodeFS.mkdirSync(folder, { recursive: true });
  const what = `${PACKAGES[program]}@${version}`;
  const quiet = ["--ignore-scripts", "--no-audit", "--no-fund"];
  for (const pause of DOWNLOAD_PAUSES) {
    await NodeTimersPromises.setTimeout(pause);
    const npm = NodeChildProcess.spawnSync("npm", ["install", "--prefix", folder, ...quiet, what], {
      encoding: "utf8",
      timeout: 60_000,
    });
    // npm ends well also when it could not fetch the system's package, which is optional to it.
    if (npm.status === 0 && NodeFS.existsSync(systemPackage(folder, program))) {
      const installed = JSON.parse(
        NodeFS.readFileSync(
          NodePath.join(folder, "node_modules", PACKAGES[program], "package.json"),
          "utf8",
        ),
      ) as { readonly version: string };
      return installed.version;
    }
    console.log(`npm did not give ${what}: ${npm.stderr || "no package for this system"}`);
  }
  return undefined;
};

const print = (program: AgentProgram, { version, answers }: Tried, role: keyof typeof ROLES) => {
  console.log(`\n${NAMES[program]} ${version}, ${ROLES[role]}`);
  for (const { question, came, expected, seconds } of answers) {
    console.log(`  ${came === undefined ? "ok " : "RED"} ${seconds.toFixed(1)} s  ${question}`);
    if (came !== undefined) console.log(`      expected: ${expected}\n      came: ${came}`);
  }
};

const answerOf = (tried: Tried | undefined, question: string) =>
  tried?.answers.find((answer) => answer.question === question);

/** Whose change a red is, as far as the other version's answer to the same question tells. */
const whose = (question: string, red: Tried, other: Tried | undefined): string => {
  if (other === undefined) return "The other version could not be tried.";
  const answer = answerOf(other, question);
  if (answer === undefined) return `${other.version} was not asked this.`;
  if (answer.came === undefined) return `${other.version} is as expected.`;
  return other.version === red.version
    ? "Our release names this same version."
    : `${other.version} fails too, which points at our own code.`;
};

/** Each red once, on the newest version when both have it. */
const reportOf = (program: AgentProgram, named: Tried | undefined, newest: Tried | undefined) => {
  const redOf = (tried: Tried | undefined, other: Tried | undefined, role: string) =>
    (tried?.answers ?? []).flatMap(({ question, expected, came }) =>
      tried === undefined ||
      came === undefined ||
      (tried === named && answerOf(newest, question)?.came !== undefined)
        ? []
        : [
            `**${NAMES[program]} ${tried.version}, ${role}: ${question}**`,
            `- Expected: ${expected}`,
            `- Came: \`${came.replaceAll("`", "'")}\``,
            `- ${whose(question, tried, other)}`,
            "",
          ],
    );
  return [...redOf(newest, named, ROLES.newest), ...redOf(named, newest, ROLES.named)];
};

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
    const run = async (version: string, role: keyof typeof ROLES): Promise<Tried | undefined> => {
      const folder = NodePath.join(root, program, role);
      const npm = NodePath.join(folder, "npm");
      const downloaded = await download(program, version, npm);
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
    report.push(...reportOf(program, named, newest));
  }
} finally {
  NodeFS.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
}

for (const what of untried) {
  console.log(
    `::warning::${what} could not be tried: npm did not give it in ${DOWNLOAD_PAUSES.length} tries.`,
  );
}
const asNightly = values.claude === "latest" && values.codex === "latest";
const result =
  report.length > 0
    ? "failure"
    : untried.length > 0
      ? "could not be tried"
      : asNightly
        ? "success"
        : "success of the versions asked for";
console.log(`\n${result}`);
if (process.env.GITHUB_OUTPUT !== undefined) {
  NodeFS.appendFileSync(
    process.env.GITHUB_OUTPUT,
    `result=${result}\ndetails<<END-OF-DETAILS\n${report.join("\n")}\nEND-OF-DETAILS\n`,
  );
}
// The adapters keep timers of a server that runs on.
process.exit(result === "failure" ? 1 : 0);
