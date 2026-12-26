/**
 * `mate computer` - work on the person's own computers (see `zerops/computer/wire.ts`).
 *
 * Agents call it through the `computer` shim on their PATH, which passes every word after `--`, so an
 * app command's flags reach the computer untouched. Each command asks the computer over the link and
 * ends as the thing there ended.
 */
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalDate:off globalTimers:off
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeStreamPromises from "node:stream/promises";

import type { ZeropsComputerSystem } from "@t3tools/contracts";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { Argument, Command } from "effect/cli";

import { resolveBaseDir } from "../os-jank.ts";
import {
  admit,
  attach,
  readComputerRecord,
  readComputerRecords,
  ownerKept,
} from "../zerops/computer/attach.ts";
import {
  ask,
  askJson,
  type Asked,
  ComputerAnswer,
  forgetComputer,
  openCurrentLink,
  openLink,
  readProgram,
  type Session,
} from "../zerops/computer/client.ts";
import { COMPUTER_HELP, parseComputerCall } from "../zerops/computer/command.ts";
import {
  chooseComputer,
  computerPaths,
  type ComputerPaths,
  type ComputerRecord,
  type ComputerStatusReport,
  connectLines,
  describeComputer,
  NONE_EXIT,
  renderComputerStatus,
  reported,
} from "../zerops/computer/record.ts";
import { invite, wayTo } from "../zerops/computer/door.ts";
import { renderSetup } from "../zerops/computer/setupScripts.ts";
import {
  decodeHello,
  END,
  ERR,
  type FileHead,
  FilesCut,
  headLine,
  makePieceReader,
  type Missing,
  parseEnd,
  readFiles,
  type RunEnd,
} from "../zerops/computer/wire.ts";
import { makeWindowReader } from "../zerops/computer/windowWire.ts";

class ComputerFailure extends Error {
  readonly exitCode: number;
  constructor(message: string, exitCode = 1) {
    super(message);
    this.exitCode = exitCode;
  }
}

/** How long a call waits for a computer that dropped off while something of it runs there. */
const COME_BACK_MS = 10 * 60_000;
const SHOT_WAIT_MS = 20_000;
const PIECE = 256 * 1024;
/** The computer is not here now: worth another try later. */
const AWAY_EXIT = 75;

const env = (name: string): string | undefined => process.env[name]?.trim() || undefined;

const projectId = (): string => {
  const id = env("T3CODE_ZEROPS_PROJECT_ID") ?? env("projectId");
  if (id === undefined) throw new ComputerFailure("computer works only inside a Zerops Mate.");
  return id;
};
const hostname = (): string => env("hostname") ?? "zcp";
const publicAddress = (): string => {
  const address = env("zeropsSubdomain");
  if (address === undefined) throw new ComputerFailure("This Mate has no public address.");
  return new URL(address).origin;
};

const connectWords = () => connectLines(projectId(), hostname());

/** Every computer this Mate has; a record that cannot be read is said, never left out. */
const keptOf = (paths: ComputerPaths): ReadonlyArray<ComputerRecord> => {
  const { computers, unreadable } = readComputerRecords(paths);
  if (unreadable) throw new ComputerFailure(`A computer's record in ${paths.dir} cannot be read.`);
  return computers;
};

const report = async (paths: ComputerPaths): Promise<ComputerStatusReport> => ({
  connect: connectWords(),
  computers: await Promise.all(
    keptOf(paths).map(async ({ id, computer }) => {
      const link = await openCurrentLink(paths.socket(id));
      link?.session.close();
      return reported(link?.state.computer ?? computer, link !== undefined);
    }),
  ),
});

/** The computer a command is for. */
interface Target {
  readonly record: ComputerRecord;
  readonly file: string;
  readonly socket: string;
  /** What another command adds to mean this one too. */
  readonly on: string;
}

const targetOf = (paths: ComputerPaths, on: string | undefined): Target => {
  const record = chooseComputer(keptOf(paths), on, connectWords());
  if ("refused" in record) throw new ComputerFailure(record.refused, record.exitCode);
  return {
    record,
    file: paths.record(record.id),
    socket: paths.socket(record.id),
    on: on === undefined ? "" : ` --on "${on}"`,
  };
};

const linkTo = async ({ record, socket }: Target) => {
  const link = await openCurrentLink(socket);
  if (link !== undefined) return link;
  throw new ComputerFailure(
    describeComputer({ ...record.computer, here: false }, connectWords()),
    AWAY_EXIT,
  );
};
const connected = async (target: Target): Promise<Session> => (await linkTo(target)).session;

/** Prints pieces as they come; the run's end when the stream carried it. */
const print = async (
  asked: Asked,
  reader: ReturnType<typeof makePieceReader>,
): Promise<RunEnd | undefined> => {
  try {
    for await (const chunk of asked as AsyncIterable<Uint8Array>) {
      for (const { kind, bytes } of reader.push(chunk)) {
        if (kind === END) return parseEnd(bytes);
        const to = kind === ERR ? process.stderr : process.stdout;
        if (!to.write(bytes)) await new Promise((resolve) => to.once("drain", resolve));
      }
    }
  } catch {
    // Cut off: the caller asks again from where it was.
  }
  return undefined;
};

/** Follows a run to its end, through as many links as it takes. */
const follow = async (target: Target, first: Session, id: string): Promise<RunEnd> => {
  const reader = makePieceReader();
  let session: Session | undefined = first;
  let awaySince: number | undefined;
  while (true) {
    if (session !== undefined) {
      const asked = await ask(session, "GET", `/runs/${id}?from=${reader.read}`).catch(
        (error: unknown) => {
          if (error instanceof ComputerAnswer && error.status === 404) {
            throw new ComputerFailure(`The computer has no run ${id} any more: it was restarted.`);
          }
          return undefined;
        },
      );
      if (asked !== undefined) {
        awaySince = undefined;
        const end = await print(asked, reader);
        if (end !== undefined) return end;
      }
      reader.restart();
      session.close();
      session = undefined;
    }
    if (awaySince === undefined) {
      awaySince = Date.now();
      console.error(
        `[The computer dropped off. The run goes on there; waiting for it to come back.]`,
      );
    }
    if (readComputerRecord(target.file) === undefined) {
      throw new ComputerFailure(
        "The person stopped using that computer, and the run ended with it.",
        NONE_EXIT,
      );
    }
    if (Date.now() - awaySince > COME_BACK_MS) {
      throw new ComputerFailure(
        `The computer is still away. The run goes on there: computer wait${target.on} ${id} reads on when it is back.`,
        AWAY_EXIT,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    session = await openLink(target.socket);
  }
};

const endCode = (end: RunEnd): number => {
  if (end.stopped) console.error("[Stopped.]");
  return end.code;
};

const run = async (target: Target, line: string, label: string | undefined): Promise<number> => {
  const session = await connected(target);
  const copy = NodePath.basename(process.cwd());
  const { id, copied } = await askJson<{ id: string; copied: boolean }>(session, "POST", "/runs", {
    line,
    copy,
    label,
  });
  if (!copied) {
    console.error(
      `[No copy of ${copy} is on the computer yet (computer copy), so this runs in the Mate's folder there.]`,
    );
  }
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.once(signal, () => {
      void openLink(target.socket)
        .then((link) => link && askJson(link, "DELETE", `/runs/${id}`))
        .catch(() => {})
        .finally(() => process.exit(130));
    });
  }
  if (!process.stdin.isTTY) {
    void ask(session, "PUT", `/runs/${id}/input`, (stream) => {
      process.stdin.on("error", () => {});
      process.stdin.pipe(stream);
    }).catch(() => {});
  }
  return endCode(await follow(target, session, id));
};

/** What a directory holds and git would keep, as rsync reads the .gitignore files in it. */
const listed = (cwd: string): ReadonlyArray<FileHead> => {
  const said = NodeChildProcess.spawnSync(
    "rsync",
    [
      "-an8",
      "--out-format=%n",
      "--filter=:- .gitignore",
      "--exclude=.git/",
      `${cwd}/`,
      NodePath.join(cwd, ".zerops-nowhere"),
    ],
    { encoding: "utf8", maxBuffer: 512 * 1024 * 1024 },
  );
  if (said.status !== 0) throw new ComputerFailure(`Could not list ${cwd}: ${said.stderr.trim()}`);
  return said.stdout.split("\n").flatMap((line): ReadonlyArray<FileHead> => {
    const to = line.replace(/ -> .*$/, "");
    if (to === "" || to.endsWith("/")) return [];
    const stat = NodeFS.lstatSync(NodePath.join(cwd, to), { throwIfNoEntry: false });
    if (stat === undefined) return [];
    const at = Math.floor(stat.mtimeMs / 1000) * 1000;
    if (stat.isSymbolicLink()) {
      return [{ to, size: 0, at, mode: 0o777, link: NodeFS.readlinkSync(NodePath.join(cwd, to)) }];
    }
    return stat.isFile() ? [{ to, size: stat.size, at, mode: stat.mode & 0o777 }] : [];
  });
};

/** Whether something ended only because its connection did, and not for a reason of its own. */
const wasCut = (error: unknown): boolean => {
  if (error instanceof FilesCut) return error.cut;
  if (error instanceof ComputerAnswer) return error.status === 503;
  const code = (error as NodeJS.ErrnoException).code ?? "";
  return (
    code.startsWith("ERR_HTTP2_") || code === "ERR_STREAM_PREMATURE_CLOSE" || code === "ECONNRESET"
  );
};

/** Does `work` on a link, and again on the next one for as long as only cuts end it. */
const throughCuts = async <A>(
  target: Target,
  work: (session: Session) => Promise<A>,
): Promise<A> => {
  let session = await connected(target);
  while (true) {
    try {
      return await work(session);
    } catch (error) {
      if (!wasCut(error)) throw error;
    } finally {
      session.close();
    }
    console.error("[The computer dropped off. This goes on when it is back.]");
    session = await comeBack(target);
  }
};
const comeBack = async (target: Target): Promise<Session> => {
  for (const since = Date.now(); Date.now() - since < COME_BACK_MS;) {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    if (readComputerRecord(target.file) === undefined) {
      throw new ComputerFailure("The person stopped using that computer.", NONE_EXIT);
    }
    const session = await openLink(target.socket);
    if (session === undefined) continue;
    // A link that is just ending still takes calls: only an answer says that it is back.
    const answers = await askJson(session, "GET", "/state").then(
      () => true,
      () => false,
    );
    if (answers) return session;
    session.close();
  }
  throw new ComputerFailure(
    "The computer is still away. What arrived is kept: the same command goes on from there.",
    AWAY_EXIT,
  );
};

const copy = (target: Target): Promise<number> => throughCuts(target, (session) => copyOn(session));

const copyOn = async (session: Session): Promise<number> => {
  const cwd = process.cwd();
  const name = NodePath.basename(cwd);
  const files = listed(cwd);
  const path = `path=${encodeURIComponent(name)}`;
  const missing = await askJson<ReadonlyArray<Missing>>(
    session,
    "POST",
    `/copy/plan?${path}`,
    files,
  );
  const wanted = new Map(missing.map((file) => [file.to, file.from]));
  let bytes = 0;
  if (wanted.size > 0) {
    const source = async function* () {
      for (const head of files) {
        const had = wanted.get(head.to);
        if (had === undefined) continue;
        // Read whole or not at all: a file that changes under the copy is sent as it is now.
        const body =
          head.link === undefined
            ? NodeFS.readFileSync(NodePath.join(cwd, head.to))
            : Buffer.alloc(0);
        // It changed since it was listed: what came of it before is of another version.
        const from = body.length === head.size ? had : 0;
        bytes += body.length - from;
        yield headLine({ ...head, size: body.length, from });
        // In pieces: one that is written whole is held in memory until the last byte has left.
        for (let at = from; at < body.length; at += PIECE) yield body.subarray(at, at + PIECE);
      }
      yield headLine({ last: true });
    };
    const answered = await ask(session, "PUT", `/copy/files?${path}`, (stream) => {
      void NodeStreamPromises.pipeline(source, stream).catch(() => {});
    });
    answered.resume();
  }
  console.log(
    `Copied ${name} to the computer: ${wanted.size} of ${files.length} files changed, ${(bytes / 1e6).toFixed(1)} MB.`,
  );
  return 0;
};

const get = async (target: Target, from: string, to: string | undefined): Promise<number> => {
  /** What came of each file, through however many links. */
  const had = new Map<string, FileHead & { from: number }>();
  const place = NodePath.resolve(to ?? ".");
  const into =
    to === undefined ||
    to.endsWith("/") ||
    NodeFS.statSync(place, { throwIfNoEntry: false })?.isDirectory() === true;
  return throughCuts(target, (session) => getOn(session, from, place, into, had));
};

const getOn = async (
  session: Session,
  from: string,
  place: string,
  into: boolean,
  had: Map<string, FileHead & { from: number }>,
): Promise<number> => {
  const ofCopy = `${NodePath.basename(process.cwd())}/${from}`;
  const fetch = (path: string) =>
    ask(session, "POST", `/get?path=${encodeURIComponent(path)}`, (stream) =>
      stream.end(JSON.stringify([...had.values()])),
    );
  const asked = await fetch(ofCopy)
    .catch((error: unknown) => {
      if (error instanceof ComputerAnswer && error.status === 404) return fetch(from);
      throw error;
    })
    .catch((error: unknown) => {
      if (error instanceof ComputerAnswer && error.status === 404) {
        throw new ComputerFailure(`There is no ${from} in the Mate's folder on the computer.`, 66);
      }
      throw error;
    });
  const root = NodePath.basename(from.replace(/\/+$/, ""));
  let count = 0;
  await readFiles(asked as AsyncIterable<Uint8Array>, async (head) => {
    const rest = head.to === root ? "" : head.to.slice(root.length + 1);
    const base = into ? NodePath.join(place, root) : place;
    const path = NodePath.resolve(base, rest);
    // The computer answers with names, and a name never leads out of where the files were asked to go.
    if (path !== base && !path.startsWith(base + NodePath.sep))
      throw new ComputerFailure(`Refused ${head.to}.`);
    NodeFS.mkdirSync(NodePath.dirname(path), { recursive: true });
    count += 1;
    if (head.link !== undefined) {
      console.error(`[${head.to} is a link there and was left.]`);
      return { write: async () => {}, end: async () => {} };
    }
    const came = { ...head, from: head.from ?? 0 };
    // Whole since an earlier link.
    if (had.has(head.to) && came.from === head.size) {
      return { write: async () => {}, end: async () => {} };
    }
    // Beside its place until it is whole, so nobody takes a half of it for the file.
    const part = `${path}.${process.pid}.zerops-part`;
    const file = await NodeFS.promises.open(part, came.from > 0 ? "a" : "w");
    had.set(head.to, came);
    return {
      write: async (bytes) => {
        await file.write(bytes);
        came.from += bytes.length;
      },
      cut: () => file.close(),
      end: async () => {
        await file.close();
        NodeFS.renameSync(part, path);
        NodeFS.utimesSync(path, head.at / 1000, head.at / 1000);
        if (count <= 20) console.log(path);
      },
    };
  });
  if (count > 20) console.log(`and ${count - 20} more`);
  return 0;
};

/** The open app's window as the tab shows it: silent, so it waits for nobody. */
const screenshot = async (target: Target, out: string): Promise<number> => {
  const session = await connected(target);
  const asked = await ask(session, "GET", "/window?own").catch(() => {
    throw new ComputerFailure(
      "No app is open there. Open one with computer open <app>; a render or a headless browser makes its own pictures (computer get).",
      66,
    );
  });
  const timer = setTimeout(() => asked.close(), SHOT_WAIT_MS);
  const reader = makeWindowReader();
  for await (const chunk of asked as AsyncIterable<Uint8Array>) {
    for (const message of reader.push(chunk)) {
      if (message.type !== "frame") continue;
      clearTimeout(timer);
      const path = NodePath.resolve(out.replace(/\.(png|jpe?g)$/i, "") + ".jpg");
      NodeFS.mkdirSync(NodePath.dirname(path), { recursive: true });
      NodeFS.writeFileSync(path, message.bytes);
      console.log(path);
      return 0;
    }
  }
  throw new ComputerFailure("The app shows no window now.", 66);
};

const app = async (target: Target, route: string, body: object): Promise<number> => {
  const session = await connected(target);
  const asked = await ask(session, "POST", route, (stream) => stream.end(JSON.stringify(body)));
  const end = await print(asked, makePieceReader());
  return end?.code ?? AWAY_EXIT;
};

const runComputer = async (args: ReadonlyArray<string>, baseDir: string): Promise<number> => {
  const paths = computerPaths(baseDir);
  const { on, command } = parseComputerCall(args);
  const target = () => targetOf(paths, on);
  switch (command._tag) {
    case "help":
      console.log(COMPUTER_HELP);
      return 0;
    case "usage":
      throw new ComputerFailure(command.message, 64);
    case "status": {
      const now = await report(paths);
      if (command.json) {
        console.log(JSON.stringify(now));
        return 0;
      }
      const { text, exitCode } = renderComputerStatus(now);
      console.log(text);
      return exitCode;
    }
    case "copy":
      return copy(target());
    case "get":
      return get(target(), command.from, command.to);
    case "run":
      return run(target(), command.line, command.label);
    case "runs": {
      const { state } = await linkTo(target());
      for (const { id, label, startedAt } of state.runs) {
        console.log(`${id}  ${label}  ${Math.round((Date.now() - startedAt) / 1000)} s`);
      }
      if (state.runs.length === 0) console.log("Nothing is running there.");
      return 0;
    }
    case "wait": {
      const meant = target();
      return endCode(await follow(meant, await connected(meant), command.id));
    }
    case "stop":
      await askJson(await connected(target()), "DELETE", `/runs/${command.id}`);
      return 0;
    case "open":
      return app(target(), "/open", { app: command.app, copy: NodePath.basename(process.cwd()) });
    case "device":
      return app(target(), "/device", { words: command.words });
    case "screenshot":
      return screenshot(target(), command.out ?? `/tmp/computer-screenshots/${Date.now()}.jpg`);
    case "forget": {
      const { record } = target();
      const wasHere = await forgetComputer(paths, record.id);
      console.log(
        wasHere
          ? `${record.computer.name} is forgotten: this Mate's connection is removed from it.`
          : `${record.computer.name} is forgotten. This Mate's connection is removed from it once it reaches this Mate again.`,
      );
      return 0;
    }
    case "setup": {
      const program = readProgram();
      if (program === undefined) {
        throw new ComputerFailure(
          "This Mate has no Zerops Mate Connector to send. Update it in its settings.",
        );
      }
      process.stdout.write(
        renderSetup(command.system as ZeropsComputerSystem, {
          project: projectId(),
          host: `${hostname()}.zerops`,
          program,
          ...(command.web
            ? { web: { ...wayTo(paths, publicAddress()), code: invite(paths) } }
            : {}),
        }),
      );
      return 0;
    }
    case "attach": {
      const hello = decodeHello(command.hello);
      if (hello === undefined) throw new ComputerFailure("Not a computer's word.", 64);
      const refused = admit(hello, projectId(), readComputerRecord(paths.record(hello.id)));
      return refused === 0
        ? attach(
            hello,
            paths,
            () => ownerKept(`${baseDir}/userdata`),
            process.stdin,
            process.stdout,
          )
        : refused;
    }
  }
};

/** A failure the reader can act on prints as one line; anything else is a bug and throws. */
const runReportingFailure = async (
  args: ReadonlyArray<string>,
  baseDir: string,
): Promise<number> => {
  try {
    return await runComputer(args, baseDir);
  } catch (cause) {
    if (cause instanceof FilesCut) {
      console.error(cause.message);
      return 1;
    }
    if (!(cause instanceof ComputerFailure) && !(cause instanceof ComputerAnswer)) throw cause;
    console.error(cause.message);
    return cause instanceof ComputerFailure ? cause.exitCode : cause.status === 503 ? AWAY_EXIT : 1;
  }
};

export const computerCommand = Command.make("computer", {
  args: Argument.String("args").pipe(
    Argument.withDescription("A computer command and its arguments; run `computer help`."),
    Argument.variadic(),
  ),
}).pipe(
  Command.withDescription("Work on the person's own computers, connected to this Mate."),
  Command.withHandler(
    Effect.fn("cli.computer")(function* ({ args }) {
      const home = yield* Config.String("T3CODE_HOME").pipe(Config.option);
      const baseDir = yield* resolveBaseDir(Option.getOrUndefined(home));
      const code = yield* Effect.promise(() => runReportingFailure(args, baseDir));
      // An open stdin or a link would keep the process after its answer.
      yield* Effect.sync(() => {
        process.stdout.write("", () => process.exit(code));
      });
    }),
  ),
);
