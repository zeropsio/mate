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

import { conversationIn } from "../providerThread.ts";
import { resolveBaseDir } from "../os-jank.ts";
import {
  admit,
  computerPerson,
  attach,
  readComputerRecord,
  linkOut,
  readComputerRecords,
  ownerKept,
  wasEnded,
} from "../zerops/computer/attach.ts";
import {
  ask,
  askJson,
  type Asked,
  ComputerAnswer,
  forgetFromCommand,
  isRefused,
  openCurrentLink,
  openLink,
  readAll,
  readProgram,
  type Session,
} from "../zerops/computer/client.ts";
import type { ListedIn, Received } from "../zerops/computer/host/files.ts";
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
  renderComputerRun,
  renderComputerStatus,
  reported,
} from "../zerops/computer/record.ts";
import { renderSetup } from "../zerops/computer/setupScripts.ts";
import {
  decodeHello,
  END,
  ERR,
  type FileHead,
  FilesCut,
  headLine,
  type HostState,
  landsAt,
  makePieceReader,
  NOT_ALLOWED_EXIT,
  NOT_OWN_WORK,
  NOT_OWN_WORK_WORDS,
  doorWords,
  OVER_WORDS,
  parseEnd,
  PICTURE,
  readFiles,
  RECORDS_UNREAD_WORDS,
  refusalWords,
  type RunEnd,
  STOPPED_CODE,
  STOPPED_WORDS,
} from "../zerops/computer/wire.ts";
import { readWork, refusedWork, isOwnWork } from "../zerops/computer/ownWork.ts";
import { copyName } from "../zerops/computer/copyName.ts";
import { openWhole, savePicture } from "../zerops/computer/whole.ts";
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
/** The computer is not here now: worth another try later. */
const AWAY_EXIT = 75;

const env = (name: string): string | undefined => process.env[name]?.trim() || undefined;

const projectId = (): string => {
  const id = env("T3CODE_ZEROPS_PROJECT_ID") ?? env("projectId");
  if (id === undefined) throw new ComputerFailure("computer works only inside a Zerops Mate.");
  return id;
};
const hostname = (): string => env("hostname") ?? "zcp";

const connectWords = () => connectLines(projectId(), hostname());

const report = async (
  paths: ComputerPaths,
  records: readonly ComputerRecord[],
): Promise<ComputerStatusReport> => ({
  connect: connectWords(),
  computers: await Promise.all(
    records.map(async ({ id, computer }) => {
      const link = await openCurrentLink(paths.socket(id));
      link?.session.close();
      return reported({ id, computer: link?.state.computer ?? computer }, link !== undefined);
    }),
  ),
});

/** The computer a command is for. */
interface Target {
  readonly record: ComputerRecord;
  readonly file: string;
  readonly socket: string;
  /** What this directory is called there. */
  readonly copy: () => string;
  /** What another command adds to mean this one too. */
  readonly on: string;
}

const targetOf = (
  paths: ComputerPaths,
  records: readonly ComputerRecord[],
  on: string | undefined,
): Target => {
  const record = chooseComputer(records, on);
  if ("refused" in record) throw new ComputerFailure(record.refused, record.exitCode);
  return {
    record,
    file: paths.record(record.id),
    socket: paths.socket(record.id),
    copy: () => copyName(paths.copies(record.id), process.cwd()),
    on: on === undefined ? "" : ` --on "${on}"`,
  };
};

const linkTo = async ({ record, socket }: Target) => {
  const link = await openCurrentLink(socket);
  if (link !== undefined) return link;
  throw new ComputerFailure(describeComputer({ ...record.computer, here: false }), AWAY_EXIT);
};
const connected = async (target: Target): Promise<Session> => (await linkTo(target)).session;

/** Keeps a picture where the Mate can look at it, and says where. */
const keepPicture = (bytes: Uint8Array, out: string): void => {
  const path = savePicture(bytes, out);
  if (typeof path !== "string") {
    throw new ComputerFailure(`${path.exists} already exists. Choose another screenshot name.`);
  }
  console.log(path);
};
let kept = 0;
const pictureName = (): string => {
  kept += 1;
  return `/tmp/computer-screenshots/${Date.now()}-${kept}.jpg`;
};

/** Prints pieces as they come; the run's end when the stream carried it. */
const print = async (
  asked: Asked,
  reader: ReturnType<typeof makePieceReader>,
  out?: string,
): Promise<RunEnd | undefined> => {
  try {
    for await (const chunk of asked as AsyncIterable<Uint8Array>) {
      for (const { kind, bytes } of reader.push(chunk)) {
        if (kind === END) return parseEnd(bytes);
        if (kind === PICTURE) {
          keepPicture(bytes, out ?? pictureName());
          continue;
        }
        const to = kind === ERR ? process.stderr : process.stdout;
        if (!to.write(bytes)) await new Promise((resolve) => to.once("drain", resolve));
      }
    }
  } catch (error) {
    if (error instanceof ComputerFailure) throw error;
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
          if (isRefused(error)) {
            session?.close();
            throw error;
          }
          if (error instanceof ComputerAnswer && error.status === 404) {
            throw new ComputerFailure(
              `The computer has no output for run ${id}. Its result is unknown.`,
            );
          }
          if (error instanceof ComputerAnswer && error.status === 409) {
            throw new ComputerFailure(
              `${error.message} Once it is, computer wait${target.on} ${id} reads on.`,
              NOT_ALLOWED_EXIT,
            );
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
      console.error(`[The computer dropped off. Waiting for it to come back.]`);
    }
    if (readComputerRecord(target.file) === undefined) {
      throw new ComputerFailure(
        `The computer is no longer connected to this Mate. How run ${id} ended is unknown.`,
        NONE_EXIT,
      );
    }
    if (Date.now() - awaySince > COME_BACK_MS) {
      throw new ComputerFailure(
        `The computer is still away. When it is back, computer wait${target.on} ${id} reads on.`,
        AWAY_EXIT,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    session = await openLink(target.socket);
  }
};

const endCode = (end: RunEnd): number => {
  if (!end.stopped) return end.code;
  console.error("[Stopped.]");
  // Whatever the program answered as it was ended, and a connector from before says: it did not finish.
  return STOPPED_CODE;
};

const run = async (target: Target, line: string, label: string | undefined): Promise<number> => {
  const session = await connected(target);
  const copy = target.copy();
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
    const at = stat.mtimeMs;
    if (stat.isSymbolicLink()) {
      return [{ to, size: 0, at, mode: 0o777, link: NodeFS.readlinkSync(NodePath.join(cwd, to)) }];
    }
    return stat.isFile() ? [{ to, size: stat.size, at, mode: stat.mode & 0o777 }] : [];
  });
};

const copy = async (target: Target): Promise<number> => {
  const session = await connected(target);
  const cwd = process.cwd();
  const name = target.copy();
  const files = listed(cwd);
  const path = `path=${encodeURIComponent(name)}`;
  const wanted = new Set(
    await askJson<ReadonlyArray<string>>(session, "POST", `/copy/plan?${path}`, files),
  );
  let bytes = 0;
  const source = async function* () {
    for (const head of files) {
      if (!wanted.has(head.to)) continue;
      // Read whole or not at all: a file that changes under the copy is sent as it is now.
      const body =
        head.link === undefined
          ? NodeFS.readFileSync(NodePath.join(cwd, head.to))
          : Buffer.alloc(0);
      bytes += body.length;
      yield headLine({ ...head, size: body.length });
      if (body.length > 0) yield body;
    }
    yield headLine({ last: true, all: files });
  };
  const answered = await ask(session, "PUT", `/copy/files?${path}`, (stream) => {
    void NodeStreamPromises.pipeline(source, stream).catch(() => {});
  });
  // A connector from before this, busy with a run, answers with a number.
  const {
    kept = [],
    in: aside,
    links = 0,
    unmade = [],
  } = JSON.parse((await readAll(answered)).toString("utf8")) as Partial<Received>;
  session.close();
  console.log(
    `Copied ${name} to the computer: ${wanted.size} of ${files.length} files changed, ${(bytes / 1e6).toFixed(1)} MB.`,
  );
  if (links > 0) {
    console.log(
      `${links} ${links === 1 ? "link was" : "links were"} left out: with only files allowed there, the computer takes none.`,
    );
  }
  if (unmade.length > 0) {
    const names = unmade.slice(0, 20).join(", ");
    const more = unmade.length > 20 ? ` and ${unmade.length - 20} more` : "";
    console.log(
      `Links the computer's system did not let the copy make, so they are missing there: ${names}${more}`,
    );
  }
  if (kept.length > 0) {
    const names = kept.slice(0, 20).join(", ");
    const more = kept.length > 20 ? ` and ${kept.length - 20} more` : "";
    console.log(
      `Changed or made on the computer since the last copy, so the computer's own was moved to "${aside}" in the Mate's folder there: ${names}${more}`,
    );
    console.log("If a run of yours made these there, delete them from it; the person's own stay.");
  }
  return 0;
};

const list = async (target: Target, path: string, after: string): Promise<number> => {
  const session = await connected(target);
  const asked = `/list?path=${encodeURIComponent(path)}&after=${encodeURIComponent(after)}`;
  const { folder, found, next } = await askJson<ListedIn>(session, "GET", asked);
  session.close();
  // Whole paths: computer get looks for a bare name in the copy first. Windows takes / as well.
  const at = (/^[A-Za-z]:\\/u.test(folder) ? folder.replaceAll("\\", "/") : folder).replace(
    /\/$/u,
    "",
  );
  for (const { name, folder: holds, size } of found) {
    console.log(holds ? `${at}/${name}/` : `${at}/${name}  ${size} B`);
  }
  if (found.length === 0) console.log("Nothing is there.");
  if (next !== undefined) {
    console.log(`There is more. The rest: computer list${target.on} ${quoted(at)} ${quoted(next)}`);
  }
  return 0;
};
const quoted = (word: string) => `'${word.replaceAll("'", "'\\''")}'`;

/** A path that names its place by itself, as `computer list` says them. */
const WHOLE = /^(?:[/\\]|~(?:[/\\]|$)|[A-Za-z]:[/\\])/u;

const get = async (target: Target, from: string, to: string | undefined): Promise<number> => {
  const session = await connected(target);
  const ofCopy = `${target.copy()}/${from}`;
  const fetch = (path: string) => ask(session, "GET", `/get?path=${encodeURIComponent(path)}`);
  const asked = await (WHOLE.test(from) ? fetch(from) : fetch(ofCopy))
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
  const place = NodePath.resolve(to ?? ".");
  const into =
    to === undefined ||
    to.endsWith("/") ||
    NodeFS.statSync(place, { throwIfNoEntry: false })?.isDirectory() === true;
  let count = 0;
  let part: Awaited<ReturnType<typeof openWhole>> | undefined;
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.once(signal, () => {
      void part?.drop();
      process.exit(130);
    });
  }
  await readFiles(asked as AsyncIterable<Uint8Array>, async (head) => {
    const path = landsAt(place, into, head.to);
    // The computer answers with names, and a name never leads out of where the files were asked to go.
    if (path === undefined) throw new ComputerFailure(`Refused ${head.to}.`);
    NodeFS.mkdirSync(NodePath.dirname(path), { recursive: true });
    count += 1;
    if (head.link !== undefined) {
      console.error(`[${head.to} is a link there and was left.]`);
      return { write: async () => {}, end: async () => {} };
    }
    const file = (part = await openWhole(path, head.at, performance.timeOrigin));
    return {
      write: file.write,
      end: async () => {
        const stands = await file.end();
        part = undefined;
        if (stands !== path) {
          console.log(
            `${path} changed here while it came, so that one stays. The computer's is ${stands}`,
          );
        } else if (count <= 20) console.log(path);
      },
    };
  }).catch(async (error: unknown) => {
    await part?.drop();
    throw error;
  });
  if (count > 20) console.log(`and ${count - 20} more`);
  session.close();
  return 0;
};

const askWindow = (session: Parameters<typeof ask>[0]) =>
  ask(session, "GET", "/window?own").catch((error: unknown) => {
    if (isRefused(error) || (error instanceof ComputerAnswer && error.status === 409)) throw error;
    throw new ComputerFailure(
      "No app is open there. Open one with computer open <app>; a render or a headless browser makes its own pictures (computer get).",
      66,
    );
  });

/** The open app's window as the tab shows it: silent, so it waits for nobody. */
const screenshot = async (target: Target, out: string): Promise<number> => {
  const session = await connected(target);
  const asked = await askWindow(session);
  const timer = setTimeout(() => asked.close(), SHOT_WAIT_MS);
  const reader = makeWindowReader();
  for await (const chunk of asked as AsyncIterable<Uint8Array>) {
    for (const message of reader.push(chunk)) {
      if (message.type !== "frame") continue;
      clearTimeout(timer);
      keepPicture(message.bytes, out);
      return 0;
    }
  }
  // It may have ended because the person turned apps off: asked again, the computer says so.
  (await askWindow(session)).close();
  throw new ComputerFailure("The app shows no window now.", 66);
};

const app = async (target: Target, route: string, body: object, out?: string): Promise<number> => {
  const session = await connected(target);
  // Each conversation's steps stay in the app it opened itself, and go by what its person said in it:
  // its agent's shell names it, also after the agent's own session was replaced.
  const by = conversationIn(process.env);
  const asked = await ask(session, "POST", route, (stream) =>
    stream.end(JSON.stringify({ ...body, by })),
  );
  const end = await print(asked, makePieceReader(), out);
  if (end !== undefined) return end.code;
  throw new ComputerFailure(
    "The computer dropped off in the middle of this, and what was under way there stopped. How far the last step got is unknown: look before you do it again.",
    AWAY_EXIT,
  );
};

/** One picture of the open app's window: with the steps where the computer takes them, else as its tab has it. */
const picture = async (target: Target, out: string): Promise<number> => {
  const { session, state } = await linkTo(target);
  session.close();
  return state.hands === true
    ? app(target, "/device", { words: ["screenshot"], pictures: true }, out)
    : screenshot(target, out);
};

/** What was on its way is cut when the person stops the Mate there or the loan ends: that is why, not a bad link. */
const unlessStopped = async (target: Target, coming: Promise<number>): Promise<number> => {
  try {
    return await coming;
  } catch (error) {
    if (isRefused(error) || (error instanceof ComputerAnswer && error.status === 409)) throw error;
    const session = await openLink(target.socket);
    const state = session && askJson<HostState>(session, "GET", "/state");
    const computer = (await state?.catch(() => undefined))?.computer;
    session?.close();
    if (computer?.stopped !== undefined) throw new ComputerFailure(STOPPED_WORDS, NOT_ALLOWED_EXIT);
    if (computer?.loan?.over !== undefined) throw new ComputerFailure(OVER_WORDS, NOT_ALLOWED_EXIT);
    if (computer?.door?.inForce && computer.door.state !== "open")
      throw new ComputerFailure(doorWords(computer.door.state), NOT_ALLOWED_EXIT);
    throw error;
  }
};

/** What touches no connected computer, or is the computer's own end of its link. */
const FOR_ANYBODY: ReadonlySet<string> = new Set(["help", "usage", "setup", "attach"]);

const runComputer = async (
  args: ReadonlyArray<string>,
  baseDir: string,
  who: typeof readWork,
): Promise<number> => {
  const paths = computerPaths(baseDir);
  const { on, command } = parseComputerCall(args);
  const kept = readComputerRecords(paths);
  const allowed: ComputerRecord[] = [];
  const reaches = kept.unreadable || kept.computers.length > 0;
  // A computer that is away has no socket to refuse at; with none kept, anybody hears how to connect one.
  const target = () => targetOf(paths, kept.computers, on);
  if (!FOR_ANYBODY.has(command._tag) && reaches) {
    const work = await who(paths.stateDir);
    if (!work || !isOwnWork(work.cgroup))
      throw new ComputerFailure(NOT_OWN_WORK_WORDS, NOT_ALLOWED_EXIT);
    const refuse = (words: string) => {
      if (command._tag !== "status") throw new ComputerFailure(words, NOT_ALLOWED_EXIT);
      console.error(words);
    };
    if (kept.unreadable) refuse(RECORDS_UNREAD_WORDS);
    const records = command._tag === "status" ? kept.computers : [target().record];
    for (const record of records) {
      const person = computerPerson(record);
      const denied = refusedWork(paths.stateDir, work, person);
      if (denied) {
        refuse(refusalWords(record.computer.name, denied.why, denied.active));
      } else {
        allowed.push(record);
      }
    }
    if (allowed.length === 0) return NOT_ALLOWED_EXIT;
  }
  switch (command._tag) {
    case "help":
      console.log(COMPUTER_HELP);
      return 0;
    case "usage":
      throw new ComputerFailure(command.message, 64);
    case "status": {
      const now = await report(paths, allowed);
      if (command.json) {
        console.log(JSON.stringify(now));
        return 0;
      }
      const { text, exitCode } = renderComputerStatus(now);
      console.log(text);
      return exitCode;
    }
    case "copy": {
      const meant = target();
      return unlessStopped(meant, copy(meant));
    }
    case "get": {
      const meant = target();
      return unlessStopped(meant, get(meant, command.from, command.to));
    }
    case "list":
      return list(target(), command.path, command.after);
    case "run":
      return run(target(), command.line, command.label);
    case "runs": {
      const { state } = await linkTo(target());
      const now = Date.now();
      for (const run of state.runs) console.log(renderComputerRun(run, now));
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
    case "open": {
      const meant = target();
      return app(meant, "/open", { app: command.app, copy: meant.copy() });
    }
    case "device": {
      const meant = target();
      return app(meant, "/device", { words: command.words, copy: meant.copy(), pictures: true });
    }
    case "screenshot": {
      const meant = target();
      return unlessStopped(meant, picture(meant, command.out ?? pictureName()));
    }
    case "forget": {
      const { record } = target();
      const wasHere = await forgetFromCommand(paths, record.id);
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
        }),
      );
      return 0;
    }
    case "attach": {
      const hello = decodeHello(command.hello);
      if (hello === undefined) throw new ComputerFailure("Not a computer's word.", 64);
      const refused = admit(
        hello,
        projectId(),
        readComputerRecord(paths.record(hello.id)),
        wasEnded(paths, hello.id),
      );
      return refused === 0
        ? attach(hello, paths, () => ownerKept(paths.stateDir), process.stdin, linkOut())
        : refused;
    }
  }
};

/** A failure the reader can act on prints as one line; anything else is a bug and throws. */
export const runReportingFailure = async (
  args: ReadonlyArray<string>,
  baseDir: string,
  who = readWork,
): Promise<number> => {
  try {
    return await runComputer(args, baseDir, who);
  } catch (cause) {
    if (cause instanceof FilesCut) {
      console.error(cause.message);
      return 1;
    }
    if (!(cause instanceof ComputerFailure) && !(cause instanceof ComputerAnswer)) throw cause;
    console.error(cause.message);
    if (cause instanceof ComputerFailure) return cause.exitCode;
    if (cause.status === 409 || cause.status === NOT_OWN_WORK) return NOT_ALLOWED_EXIT;
    return cause.status === 503 ? AWAY_EXIT : 1;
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
