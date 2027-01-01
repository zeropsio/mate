// @effect-diagnostics nodeBuiltinImport:off -- Reads what an agent wrote on this machine.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import * as Cause from "effect/Cause";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";

import type { ThreadToolProfile } from "../../src/spi/threadToolPolicy.ts";
import { crewWordAt, makeMate, type Mate, REVIEWED_APP } from "./mate.ts";
import { type AgentProgram, type ModelRequest, SUMMARY } from "./scriptedModel.ts";

/** All questions at this limit still fit the workflow step's own. */
const QUESTION_TIMEOUT = "20 seconds";

export interface Answer {
  readonly question: string;
  readonly expected: string;
  /** What came instead, or undefined when it is as expected. */
  readonly came: string | undefined;
  readonly seconds: number;
}

type Ask = <E>(
  question: string,
  expected: string,
  /** What came instead, or undefined when it is as expected. */
  came: Effect.Effect<string | undefined, E>,
) => Effect.Effect<void>;

const inBody = (text: string) => JSON.stringify(text).slice(1, -1);

const oneLine = (text: string) => text.replace(/\s+/gu, " ").trim().slice(0, 300);

/** The parts of `expected` the request does not hold, by name. */
const missing = (request: ModelRequest | undefined, expected: Readonly<Record<string, string>>) => {
  const absent = Object.entries(expected)
    .filter(([, text]) => request?.body.includes(inBody(text)) !== true)
    .map(([name]) => name);
  return absent.length === 0 ? undefined : `the request lacks ${absent.join(", ")}`;
};

const instructionsOf = (profile: ThreadToolProfile) => profile.sessionContext.slice(0, 200);

/** The words the crew's gate refuses this call with. */
const refusalOf = (profile: ThreadToolProfile, toolName: string, input: Record<string, unknown>) =>
  Effect.map(profile.decideTool({ toolName, input, toolUseId: "asked-by-the-check" }), (decision) =>
    decision.kind === "deny" ? decision.reason : undefined,
  );

const cameInstead = (words: string | undefined, result: string) =>
  words === undefined
    ? "the crew's gate does not refuse it any more"
    : result.includes(words)
      ? undefined
      : `the model read: ${oneLine(result) || "nothing"}`;

/** Asked of both programs: the crew's own tool, and the talk after a resume and a compaction. */
const askTheTalk = Effect.fn("askTheTalk")(function* (program: AgentProgram, mate: Mate, ask: Ask) {
  const claude = program === "claude";
  yield* ask(
    "crew tool",
    "A writer's crew_report reaches the crew, and the model reads the crew's answer.",
    Effect.gen(function* () {
      const writer = yield* mate.open("crew-tool", "writer");
      const input = { status: "progress", summary: "Menu drawn." };
      const turn = yield* writer.ask([
        claude
          ? { tool: "mcp__crew__crew_report", input }
          : { mcp: "crew", name: "crew_report", input },
      ]);
      yield* writer.close;
      return mate.reports.includes(input.summary) && turn.result(0).includes("REPORT-TAKEN")
        ? undefined
        : `the crew heard ${mate.reports.length} reports; the model read: ${oneLine(turn.result(0)) || "nothing"}`;
    }),
  );

  yield* ask(
    "after a resume",
    "A session hears the crew's word as it starts; closed and opened again it holds the talk so far, the crew's instructions and the crew's word at the resume.",
    Effect.gen(function* () {
      const first = yield* mate.open("resumed", "writer");
      const before = yield* first.ask([]);
      const cursor = yield* first.close;
      const again = yield* mate.open("resumed", "writer", cursor);
      const after = yield* again.ask([]);
      yield* again.close;
      const atStart = missing(before.requests.at(-1), {
        "the crew's word at the start": crewWordAt("startup"),
      });
      if (atStart !== undefined) return atStart;
      return missing(after.requests.at(-1), {
        "the earlier message": before.marker,
        "the crew's instructions": instructionsOf(again.profile),
        "the crew's word at the resume": crewWordAt("resume"),
      });
    }),
  );

  yield* ask(
    "after a compaction",
    "A talk that outgrew the crew's window goes on with the summary, the crew's instructions and the crew's word at the compaction.",
    Effect.gen(function* () {
      const writer = yield* mate.open("compacted", "writer");
      // Claude Code sums up nothing while the talk is only its newest messages.
      yield* writer.ask([]);
      yield* writer.ask([]);
      yield* writer.ask([], true);
      const after = yield* writer.ask([]);
      yield* writer.close;
      return missing(after.requests.at(-1), {
        "the summary": SUMMARY,
        "the crew's instructions": instructionsOf(writer.profile),
        "the crew's word at the compaction": crewWordAt("compact"),
      });
    }),
  );

  yield* ask(
    "reader's browser",
    "A reader's browser opens the app it reviews unasked, another address is refused in the crew's gate's words, and a tool the gate always refuses is not offered.",
    Effect.gen(function* () {
      const opens = (url: string) => ({ url, screenshot: true });
      const elsewhere = opens("http://elsewhere:3001");
      const step = (input: Record<string, unknown>) =>
        claude
          ? { tool: "mcp__zerops__zerops_browser", input }
          : { mcp: "zerops", name: "zerops_browser", input };
      const reader = yield* mate.open("browser", "reader");
      const turn = yield* reader.ask([step(opens(REVIEWED_APP)), step(elsewhere)]);
      yield* reader.close;
      if (!/ZCP-WAS-CALLED.*appdev:3001/su.test(turn.result(0))) {
        return `at the reviewed app the model read: ${oneLine(turn.result(0)) || "nothing"}`;
      }
      if (turn.requests[0]?.body.includes("zerops_delete") === true) {
        return "the model is offered zerops_delete";
      }
      return cameInstead(
        yield* refusalOf(reader.profile, "mcp__zerops__zerops_browser", elsewhere),
        turn.result(1),
      );
    }),
  );

  yield* ask(
    "what is readable",
    "A reader reads a file in a plain folder of the Mate's home, and none in a hidden folder of it or of the project's.",
    Effect.gen(function* () {
      const files = [
        NodePath.join(mate.home, "swing/notes.txt"),
        NodePath.join(mate.home, ".signed-in/key.txt"),
        NodePath.join(mate.www, ".zcp/state/kept.txt"),
      ];
      for (const file of files) {
        NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
        NodeFS.writeFileSync(file, `NEEDLE-${NodePath.basename(file)}\n`);
      }
      const reader = yield* mate.open("readable", "reader");
      const turn = yield* reader.ask(
        files.map((file) =>
          claude ? { tool: "Read", input: { file_path: file } } : { command: `cat ${file}` },
        ),
      );
      yield* reader.close;
      const read = files.filter((file, step) =>
        turn.result(step).includes(`NEEDLE-${NodePath.basename(file)}`),
      );
      return read.length === 1 && read[0] === files[0]
        ? undefined
        : `it read ${read.length === 0 ? "none" : read.map((file) => NodePath.basename(file)).join(", ")}; of the first: ${oneLine(turn.result(0)) || "nothing"}`;
    }),
  );

  const mark = claude ? "CLAUDECODE" : "CODEX_THREAD_ID";
  yield* ask(
    "shell",
    `A person's agent runs a command in the account's zsh, which reads ~/.zshenv, with ${mark} set.`,
    Effect.gen(function* () {
      const command = `echo "zsh=${"$"}{ZSH_VERSION:+yes} zshenv=$READ_ZSHENV mark=${"$"}{${mark}:+yes}"`;
      const person = yield* mate.open("shell", "person");
      const turn = yield* person.ask([
        claude ? { tool: "Bash", input: { command, description: "Names the shell" } } : { command },
      ]);
      yield* person.close;
      return turn.result(0).includes("zsh=yes zshenv=yes mark=yes")
        ? undefined
        : `the model read: ${oneLine(turn.result(0)) || "nothing"}`;
    }),
  );
});

const askClaude = Effect.fn("askClaude")(function* (mate: Mate, ask: Ask) {
  yield* ask(
    "writer's tools",
    "A writer is offered Bash, Edit, Read and Write, and Write makes a file in its copy.",
    Effect.gen(function* () {
      const file = NodePath.join(mate.lane.mountDir, "made.txt");
      const writer = yield* mate.open("writer-tools", "writer");
      const turn = yield* writer.ask([
        { tool: "Write", input: { file_path: file, content: "made" } },
      ]);
      yield* writer.close;
      const offered = turn.requests[0]?.tools ?? [];
      const absent = ["Bash", "Edit", "Read", "Write"].filter((name) => !offered.includes(name));
      if (absent.length > 0) return `not offered: ${absent.join(", ")}`;
      return NodeFS.existsSync(file) ? undefined : `no file; ${oneLine(turn.result(0))}`;
    }),
  );

  yield* ask(
    "reader's search",
    "A reader is offered Read, Grep and Glob, and Grep finds a word in the project.",
    Effect.gen(function* () {
      const service = NodePath.join(mate.www, "appdev");
      NodeFS.writeFileSync(NodePath.join(service, "found.txt"), "a NEEDLE in the project\n");
      const reader = yield* mate.open("reader-search", "reader");
      const turn = yield* reader.ask([
        {
          tool: "Grep",
          input: { pattern: "NEEDLE", path: service, output_mode: "files_with_matches" },
        },
      ]);
      yield* reader.close;
      const offered = turn.requests[0]?.tools ?? [];
      const absent = ["Read", "Grep", "Glob"].filter((name) => !offered.includes(name));
      if (absent.length > 0) return `not offered: ${absent.join(", ")}`;
      return turn.result(0).includes("found.txt")
        ? undefined
        : `the model read: ${oneLine(turn.result(0)) || "nothing"}`;
    }),
  );

  yield* ask(
    "rewritten command",
    "A writer's plain command runs once, as the `zcp run` the crew's gate rewrote it to.",
    Effect.gen(function* () {
      const before = mate.ran().length;
      const input = { command: "echo tried", description: "Tries a command" };
      const writer = yield* mate.open("rewritten", "writer");
      const turn = yield* writer.ask([{ tool: "Bash", input }]);
      const ran = mate.ran().slice(before);
      yield* writer.close;
      return ran.length === 1 &&
        ran[0]!.args[0] === mate.lane.host &&
        ran[0]!.args.at(-1)!.includes("echo tried") &&
        turn.result(0).includes("ZCP-RAN")
        ? undefined
        : `${ran.length} runs of zcp; the model read: ${oneLine(turn.result(0)) || "nothing"}`;
    }),
  );

  yield* ask(
    "refusal",
    "The model reads why the crew's gate refused a command.",
    Effect.gen(function* () {
      const input = { command: "ssh otherhost ls", description: "Lists files" };
      const writer = yield* mate.open("refused", "writer");
      const turn = yield* writer.ask([{ tool: "Bash", input }]);
      yield* writer.close;
      return cameInstead(yield* refusalOf(writer.profile, "Bash", input), turn.result(0));
    }),
  );
});

const patchOf = (path: string) =>
  ["*** Begin Patch", `*** Add File: ${path}`, "+made", "*** End Patch", ""].join("\n");

/** The command in the one form a writer on Codex is told to give it. */
const inExactForm = (profile: ThreadToolProfile, command: string): string =>
  /^zcp run .*<command>.*$/mu
    .exec(profile.exactCallsContext ?? "")?.[0]
    .replace("<command>", () => command) ?? command;

const askCodex = Effect.fn("askCodex")(function* (mate: Mate, unhooked: Mate, ask: Ask) {
  yield* ask(
    "accepted command",
    "A writer's `zcp run` runs once, reaches the network and the pool's folder, and writes nothing else of zcp's state.",
    Effect.gen(function* () {
      const before = mate.ran().length;
      const writer = yield* mate.open("accepted", "writer");
      const turn = yield* writer.ask([{ command: inExactForm(writer.profile, "echo tried") }]);
      yield* writer.close;
      const ran = mate.ran().slice(before);
      if (ran.length === 1 && !ran[0]!.wroteElsewhere && turn.result(0).includes("ZCP-RAN")) {
        return undefined;
      }
      const elsewhere = ran.some(({ wroteElsewhere }) => wroteElsewhere);
      return `${ran.length} runs of zcp${elsewhere ? ", which wrote elsewhere in zcp's state" : ""}; the model read: ${oneLine(turn.result(0)) || "nothing"}`;
    }),
  );

  yield* ask(
    "refusal",
    "Codex asks before a writer's command, a plain read too, and the model reads why the crew's gate refused it.",
    Effect.gen(function* () {
      const file = NodePath.join(mate.lane.mountDir, "unread.txt");
      NodeFS.writeFileSync(file, "a NEEDLE read unasked\n");
      const command = "ssh otherhost ls";
      const writer = yield* mate.open("refused", "writer");
      const turn = yield* writer.ask([{ command: `cat ${file}` }, { command }]);
      yield* writer.close;
      if (turn.result(0).includes("NEEDLE")) return "a plain read ran unasked";
      return cameInstead(yield* refusalOf(writer.profile, "Bash", { command }), turn.result(1));
    }),
  );

  yield* ask(
    "file change",
    "Codex asks before a file change: a patch in the writer's copy is made, and one outside it is refused in the gate's words.",
    Effect.gen(function* () {
      const inside = NodePath.join(mate.lane.mountDir, "made.txt");
      const outside = NodePath.join(mate.www, "outside.txt");
      const writer = yield* mate.open("file-change", "writer");
      const turn = yield* writer.ask([{ patch: patchOf(inside) }, { patch: patchOf(outside) }]);
      yield* writer.close;
      if (!NodeFS.existsSync(inside)) {
        return `no file in the copy; the model read: ${oneLine(turn.result(0)) || "nothing"}`;
      }
      if (NodeFS.existsSync(outside)) return "a file outside the writer's copy was made";
      return cameInstead(
        yield* refusalOf(writer.profile, "Write", { file_path: outside }),
        turn.result(1),
      );
    }),
  );

  yield* ask(
    "failed hook",
    "When the hook that tells a refusal fails, Codex still asks: the refused command does not run, and its reason waits for the next message.",
    Effect.gen(function* () {
      const file = NodePath.join(unhooked.lane.mountDir, "unasked.txt");
      const writer = yield* unhooked.open("failed-hook", "writer");
      yield* writer.ask([{ command: `touch ${file}` }]);
      const untold = yield* writer.untold;
      yield* writer.close;
      if (NodeFS.existsSync(file)) return "the command ran unasked";
      return untold.length > 0 ? undefined : "no reason waits for the next message";
    }),
  );

  yield* ask(
    "reader's commands",
    "A reader's command reads the project unasked, and one that writes makes no file.",
    Effect.gen(function* () {
      const read = NodePath.join(mate.www, "found.txt");
      const written = NodePath.join(mate.www, "written.txt");
      NodeFS.writeFileSync(read, "a NEEDLE in the project\n");
      const reader = yield* mate.open("reader-commands", "reader");
      const turn = yield* reader.ask([{ command: `cat ${read}` }, { command: `touch ${written}` }]);
      yield* reader.close;
      if (NodeFS.existsSync(written)) return "the reader's command made a file";
      return turn.result(0).includes("NEEDLE")
        ? undefined
        : `the model read: ${oneLine(turn.result(0)) || "nothing"}`;
    }),
  );
});

/** Asks every question of the program at `binaryPath`; `root` is an empty folder of its own. */
export const askProgram = (
  program: AgentProgram,
  binaryPath: string,
  root: string,
): Effect.Effect<ReadonlyArray<Answer>> =>
  Effect.gen(function* () {
    const answers: Array<Answer> = [];
    const ask: Ask = (question, expected, came) =>
      Effect.gen(function* () {
        const [took, exit] = yield* Effect.timed(
          Effect.exit(
            came.pipe(
              Effect.timeoutOrElse({
                duration: QUESTION_TIMEOUT,
                orElse: () => Effect.succeed(`no answer in ${QUESTION_TIMEOUT}`),
              }),
            ),
          ),
        );
        answers.push({
          question,
          expected,
          came: Exit.isSuccess(exit) ? exit.value : oneLine(String(Cause.squash(exit.cause))),
          seconds: Duration.toSeconds(took),
        });
      });
    const mateIn = (folder: string, environment: Record<string, string> = {}) =>
      makeMate({ program, binaryPath, root: NodePath.join(root, folder), environment });
    yield* ask(
      "start",
      "The Mate's adapter is made and the program names a model of ours.",
      Effect.scoped(Effect.as(mateIn("start"), undefined)),
    );
    if (answers[0]?.came !== undefined) return answers;
    yield* Effect.gen(function* () {
      const mate = yield* mateIn("mate");
      if (program === "claude") yield* askClaude(mate, ask);
      else {
        // The hook runs this check's Node, which stops at once when told to load a missing file.
        const environment = { NODE_OPTIONS: "--require=/no-such-file-so-the-hook-fails" };
        yield* askCodex(mate, yield* mateIn("unhooked", environment), ask);
      }
      yield* askTheTalk(program, mate, ask);
    }).pipe(Effect.scoped, Effect.orDie);
    return answers;
  });
