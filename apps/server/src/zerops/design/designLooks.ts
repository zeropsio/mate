// @effect-diagnostics nodeBuiltinImport:off
/**
 * What an agent's tool call showed of the project's designs, read from what the call did with files
 * (`SpiFileUse`, the same for every driver): a page shown WHOLE (`cat` of it, a loop of `cat`, a
 * `sed -n p` of it, its picture by the screen address, a read tool on all of it), a part (a range,
 * `head`, a `grep` that prints lines, a read tool on some lines), and a page it took and wrote back
 * in the same call (`sed -i`, a script that reads the page and writes it, an edit or a patch). A
 * name in a script that only writes, `grep -c`, `ls` or `wc` shows nothing. Relative names are read
 * against the folder the call began in, then its own `cd`s; a folder not known shows nothing.
 */
import * as NodePath from "node:path";

import type { SpiFileUse } from "@t3tools/contracts";
import { DESIGNS_FOLDER, PROJECT_HOME } from "@t3tools/shared/design/format";

/** Of one design: the files shown whole, in part, and taken and written back; `any`: every page. */
export interface DesignLooks {
  /** The paths of it the call named, read against its folder; `""`: the design, a folder or a glob. */
  readonly named: ReadonlyArray<string>;
  readonly whole: ReadonlyArray<string>;
  readonly wholeAny: boolean;
  readonly part: ReadonlyArray<string>;
  readonly partAny: boolean;
  readonly edited: ReadonlyArray<string>;
  /**
   * The files it changed where they stand, nothing else of them touched: an edit tool, `sed -i`,
   * `perl -i`, a patch. A script that reads a page and writes it back is not one: what it kept of
   * the page is not known.
   */
  readonly inPlace: ReadonlyArray<string>;
  /** The paths it took away by name (`rm`, `mv` from, a delete); `""`: the design itself. */
  readonly removed: ReadonlyArray<string>;
}

/** What a call works on where it stands in one design, from what it was given (`DesignLooks`). */
export type CallWorks = Pick<DesignLooks, "inPlace" | "removed">;

interface Found {
  /** Every path of it the call named, read against its folder (`""`: the design itself). */
  named: Set<string>;
  whole: Set<string>;
  wholeAny: boolean;
  part: Set<string>;
  partAny: boolean;
  edited: Set<string>;
  inPlace: Set<string>;
  removed: Set<string>;
}

const IN_DESIGN = new RegExp(`(?:^|/)${PROJECT_HOME}/${DESIGNS_FOLDER}/([^/]+)(?:/(.*))?$`, "u");
const SCREEN_ADDRESS =
  /[?&]design=([^&\s"'#]+)&screen=([^&\s"'#]+)|[?&]screen=([^&\s"'#]+)&design=([^&\s"'#]+)/gu;
const GLOB = /[*?[{]/u;

/** Where a path stands, against `cwd`: the design and the path in it; null outside the designs or where not known. */
const inDesign = (
  cwd: string | undefined,
  name: string,
): { design: string; file: string } | null => {
  if (!name.startsWith("/") && cwd === undefined) return null;
  const at = NodePath.posix.normalize(
    name.startsWith("/") ? name : NodePath.posix.join(cwd!, name),
  );
  const match = IN_DESIGN.exec(at);
  return match === null ? null : { design: match[1]!, file: (match[2] ?? "").replace(/\/$/u, "") };
};

/** A shell word without its quotes. */
const unquote = (word: string) => word.replace(/^(['"])(.*)\1$/su, "$2");

/** Words of a simple command, quotes kept together. */
const wordsOf = (command: string): Array<string> =>
  [...command.matchAll(/'[^']*'|"(?:\\.|[^"\\])*"|[^\s]+/gu)].map(([word]) => word);

/** Heredoc bodies cut out of a command, and the text that runs. */
const heredocs = (text: string): { readonly run: string; readonly bodies: Array<string> } => {
  const lines = text.split("\n");
  const run: Array<string> = [];
  const bodies: Array<string> = [];
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at]!;
    run.push(line);
    const opened = /<<-?\s*['"]?([A-Za-z_][\w]*)['"]?/u.exec(line);
    if (opened === null) continue;
    const body: Array<string> = [];
    for (at++; at < lines.length && lines[at]!.trim() !== opened[1]; at++) body.push(lines[at]!);
    bodies.push(body.join("\n"));
  }
  return { run: run.join("\n"), bodies };
};

/** A Python body's pages it opens to read and to write, by literal or by a name given one. */
const pythonOpens = (body: string) => {
  const given = new Map<string, string>();
  for (const [, name, , value] of body.matchAll(/(\w+)\s*=\s*(['"])([^'"\n]+)\2/gu))
    if (!given.has(name!)) given.set(name!, value!);
  const reads = new Set<string>();
  const writes = new Set<string>();
  for (const [, arg, mode] of body.matchAll(
    /open\(\s*([^,()]+?)\s*(?:,\s*['"]([rwab+]+)['"]\s*)?\)/gu,
  )) {
    const quoted = /^(['"])(.+)\1$/u.exec(arg!.trim());
    const file = quoted !== null ? quoted[2]! : given.get(arg!.trim());
    if (file === undefined) continue;
    if (mode !== undefined && /[wa]/u.test(mode)) writes.add(file);
    else reads.add(file);
  }
  return { reads, writes };
};

const note = (found: Map<string, Found>, design: string) => {
  const one = found.get(design) ?? {
    named: new Set<string>(),
    whole: new Set<string>(),
    wholeAny: false,
    part: new Set<string>(),
    partAny: false,
    edited: new Set<string>(),
    inPlace: new Set<string>(),
    removed: new Set<string>(),
  };
  found.set(design, one);
  return one;
};

/**
 * A command's simple commands in order, each as the stages of its pipe (`|`), split where the
 * shell splits them (newline, `;`, `&&`, `||`, `&`), never inside quotes.
 */
const pipelines = (run: string): Array<Array<string>> => {
  const all: Array<Array<string>> = [[""]];
  let quote: string | null = null;
  for (let at = 0; at < run.length; at++) {
    const char = run[at]!;
    const stages = all.at(-1)!;
    const add = (more: string) => {
      stages[stages.length - 1] += more;
    };
    if (quote !== null) {
      add(char);
      if (char === quote) quote = null;
      else if (char === "\\" && quote === '"') add(run[++at] ?? "");
      continue;
    }
    const two = run.slice(at, at + 2);
    if (char === "'" || char === '"') {
      quote = char;
      add(char);
    } else if (char === "\\") add(char + (run[++at] ?? ""));
    else if (two === "&&" || two === "||") {
      all.push([""]);
      at++;
    } else if (char === "\n" || char === ";") all.push([""]);
    else if (char === "|") {
      stages.push("");
      if (run[at + 1] === "&") at++;
    } else if (char === "&" && run[at - 1] !== ">" && run[at + 1] !== ">") all.push([""]);
    else add(char);
  }
  return all
    .map((stages) => stages.map((stage) => stage.trim()))
    .filter((stages) => stages[0] !== "");
};

/** A stage that lets no line of what it is given through to the agent: a count, a sum, a file. */
const silences = (stage: string) => {
  const [verb, ...args] = wordsOf(stage);
  return (
    /^(wc|md5sum|shasum|sha\d*sum|cksum|true|:)$/u.test(verb ?? "") ||
    (verb === "grep" && args.some((arg) => /^-[a-zA-Z]*[clLq]/u.test(arg))) ||
    args.some((arg) => /^1?>>?(?!&)/u.test(arg))
  );
};

/** One shell command's looks, its `cd`s followed in order from `began`; the folder it ends in. */
const shellLooks = (text: string, began: string | undefined, found: Map<string, Found>) => {
  const { run, bodies } = heredocs(text);
  let cwd = began;
  const loops = new Map<string, Array<string>>();
  // What the stage being read shows: as it says, only a part of it when its lines are piped on,
  // nothing when a later stage lets none through.
  let reach: "uncut" | "part" | "none" = "uncut";
  const shown = (name: string, wholly: boolean) => {
    if (reach === "none") return;
    const whole = wholly && reach === "uncut";
    const where = inDesign(cwd, unquote(name));
    if (where === null) return;
    // A glob over the pages is every page; over a folder in the design, none of its pages.
    if (GLOB.test(where.file) && where.file.includes("/")) return;
    const one = note(found, where.design);
    const any = where.file === "" || GLOB.test(where.file);
    if (whole) {
      if (any) one.wholeAny = true;
      else one.whole.add(where.file);
    }
    if (any) one.partAny = true;
    else one.part.add(where.file);
  };
  const files = (args: ReadonlyArray<string>) =>
    args.flatMap((arg) => {
      const loop = /^"?\$\{?(\w+)\}?"?$/u.exec(arg);
      if (loop !== null) return loops.get(loop[1]!) ?? [];
      return arg.startsWith("-") || arg.includes("$") ? [] : [arg];
    });
  let heredoc = -1;
  // A group piped on (`done | head`, `} | grep`): all it showed is a part.
  let groupPiped = false;
  const pieces = pipelines(run).flatMap((stages) => {
    if (stages.length > 1 && /^(done|fi|esac|\}|\))$/u.test(stages[0]!)) groupPiped = true;
    return stages.map((piece, at) => ({
      piece,
      reach: stages.slice(at + 1).some(silences)
        ? ("none" as const)
        : at < stages.length - 1
          ? ("part" as const)
          : ("uncut" as const),
    }));
  });
  for (const { piece, reach: its } of pieces) {
    reach = its;
    const words = wordsOf(piece.trim().replace(/^(do|then|else)\s+/u, ""));
    const [verb, ...args] = words;
    // Every word that is a path in a design names it, a redirect's file too: where it writes.
    for (const [at, word] of args.entries()) {
      // A heredoc's mark and the word after a bare `<<` name no file.
      if (word.startsWith("<") || /^<<-?$/u.test(args[at - 1] ?? "")) continue;
      const bare = unquote(word.replace(/^\d*>>?/u, ""));
      // A path is one word of a file's letters: text, markup or a script names nothing.
      if (!/^[\w./@{}*?[\]+-]+$/u.test(bare) || bare.startsWith("-")) continue;
      const where = verb === "cd" ? null : inDesign(cwd, bare);
      if (where !== null && !(GLOB.test(where.file) && where.file.includes("/")))
        note(found, where.design).named.add(GLOB.test(where.file) ? "" : where.file);
    }
    if (/<<-?\s*['"]?[A-Za-z_]/u.test(piece)) heredoc++;
    if (verb === undefined) continue;
    if (verb === "cd") {
      // `cd` alone, `cd -`, `cd ~` or a variable: somewhere not known.
      const to = args[0] === undefined ? undefined : unquote(args[0]);
      cwd =
        to === undefined || /^[-~]|\$/u.test(to)
          ? undefined
          : to.startsWith("/")
            ? NodePath.posix.normalize(to)
            : cwd === undefined
              ? undefined
              : NodePath.posix.join(cwd, to);
    } else if (verb === "for" && args[1] === "in") loops.set(args[0]!, args.slice(2));
    else if (args.some((arg) => arg.startsWith(">"))) continue;
    else if (verb === "cat") for (const file of files(args)) shown(file, true);
    else if (verb === "sed" || verb === "perl") {
      const script =
        verb === "perl"
          ? args[args.findIndex((arg) => /^-[a-zA-Z]*e$/u.test(arg)) + 1]
          : args.find((arg) => !arg.startsWith("-"));
      const names = files(args.filter((arg) => arg !== script));
      if (args.some((arg) => /^-[a-zA-Z]*i/u.test(arg)) && script !== undefined) {
        for (const name of names) {
          const where = inDesign(cwd, unquote(name));
          if (where === null || where.file === "") continue;
          note(found, where.design).edited.add(where.file);
          note(found, where.design).inPlace.add(where.file);
        }
      } else if (verb === "sed" && args.includes("-n") && script !== undefined)
        for (const name of names) shown(name, /^p$/u.test(unquote(script)));
    } else if (verb === "rm" || verb === "unlink" || verb === "mv") {
      // What goes by name: every path an `rm` names, every but the last an `mv` moves away.
      const paths = files(args);
      for (const name of verb === "mv" ? paths.slice(0, -1) : paths) {
        const where = inDesign(cwd, unquote(name));
        if (where !== null) note(found, where.design).removed.add(where.file);
      }
    } else if (verb === "head" || verb === "tail")
      for (const file of files(args)) shown(file, false);
    else if (verb === "grep" && !args.some((arg) => /^-[a-zA-Z]*[clLq]/u.test(arg))) {
      const [, ...names] = args.filter((arg) => !arg.startsWith("-"));
      for (const file of files(names)) shown(file, false);
    } else if (/^python3?$/u.test(verb) && args.includes("-")) {
      // A script that reads a page and writes it back took the page as it stood.
      const body = bodies[heredoc] ?? "";
      const { reads, writes } = pythonOpens(body);
      for (const file of [...reads, ...writes]) {
        const where = inDesign(cwd, file);
        if (where !== null) note(found, where.design).named.add(where.file);
      }
      for (const file of writes) {
        if (!reads.has(file)) continue;
        const where = inDesign(cwd, file);
        if (where !== null && where.file !== "") note(found, where.design).edited.add(where.file);
      }
    }
  }
  if (groupPiped) for (const one of found.values()) partOnly(one);
  return cwd;
};

/** What was shown whole shown only in part. */
const partOnly = (one: Found) => {
  for (const file of one.whole) one.part.add(file);
  if (one.wholeAny) one.partAny = true;
  one.whole.clear();
  one.wholeAny = false;
};

/** Strings in a call's arguments, to a few levels. */
const stringsOf = (value: unknown, depth = 0): Array<string> =>
  typeof value === "string"
    ? [value]
    : typeof value === "object" && value !== null && depth < 5
      ? Object.values(value).flatMap((inner) => stringsOf(inner, depth + 1))
      : [];

/**
 * What a tool call showed of each design (`use`: what it did with files, `began`: where the
 * thread's shell was left, for a driver that keeps one), and where it leaves that shell. `said`:
 * the call's arguments, any picture address in them a look at that page whole.
 */
export const designLooksIn = (
  use: SpiFileUse | undefined,
  began: string | undefined,
  said: unknown,
): { readonly looks: ReadonlyMap<string, DesignLooks>; readonly leftIn: string | undefined } => {
  const found = new Map<string, Found>();
  const cwd = use?.cwd ?? (use?.carried === true ? began : undefined);
  const leftIn = use?.shell === undefined ? cwd : shellLooks(use.shell, cwd, found);
  for (const file of [
    ...(use?.read ?? []).map(({ path }) => path),
    ...(use?.edited ?? []),
    ...(use?.written ?? []),
    ...(use?.removed ?? []),
  ]) {
    const where = inDesign(cwd, file);
    if (where !== null) note(found, where.design).named.add(where.file);
  }
  for (const { path: file, whole } of use?.read ?? []) {
    const where = inDesign(cwd, file);
    if (where === null || where.file === "") continue;
    const one = note(found, where.design);
    if (whole) one.whole.add(where.file);
    one.part.add(where.file);
  }
  // An answer its driver cut reached the agent in part.
  if (use?.cut === true) for (const one of found.values()) partOnly(one);
  // An edit or a patch takes the page as it stands and writes it back.
  for (const file of use?.edited ?? []) {
    const where = inDesign(cwd, file);
    if (where === null || where.file === "") continue;
    note(found, where.design).edited.add(where.file);
    note(found, where.design).inPlace.add(where.file);
  }
  for (const file of use?.removed ?? []) {
    const where = inDesign(cwd, file);
    if (where !== null) note(found, where.design).removed.add(where.file);
  }
  for (const text of [...(use?.shell === undefined ? [] : [use.shell]), ...stringsOf(said)])
    for (const match of text.matchAll(SCREEN_ADDRESS)) {
      const [design, screen] =
        match[1] !== undefined ? [match[1], match[2]!] : [match[4]!, match[3]!];
      const one = note(found, decodeURIComponent(design));
      one.whole.add(decodeURIComponent(screen));
      one.part.add(decodeURIComponent(screen));
    }
  const looks = new Map(
    [...found].map(([design, one]) => [
      design,
      {
        named: [...one.named],
        whole: [...one.whole],
        wholeAny: one.wholeAny,
        part: [...one.part],
        partAny: one.partAny,
        edited: [...one.edited],
        inPlace: [...one.inPlace],
        removed: [...one.removed],
      },
    ]),
  );
  return { looks, leftIn: use?.carried === true ? leftIn : undefined };
};
