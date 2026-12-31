// @effect-diagnostics nodeBuiltinImport:off
/**
 * What an agent's tool call showed of the project's designs, read from what the call did with files
 * (`SpiFileUse`, the same for every driver): a page shown WHOLE (`cat` of it, a loop of `cat`, a
 * `sed -n p` of it, its picture by the screen address, a read tool on all of it), a part (a range,
 * `head`, a `grep` that prints lines, a read tool on some lines), and a page it changed where it
 * stands (`sed -i`, `perl -i`, a script that reads the page and writes it, an edit or a patch),
 * counted as a part: what it wrote there was made on what the page held. A name in a script that
 * only writes, `grep -c`, `ls` or `wc` shows nothing. Relative names are read
 * against the folder the call began in, then its own `cd`s; a folder not known shows nothing.
 */
import * as NodePath from "node:path";

import type { SpiFileUse } from "@t3tools/contracts";
import { designNamed, designPathOf } from "@t3tools/shared/design/format";

/** Of one design: the files shown whole, in part, and taken and written back; `any`: every page. */
export interface DesignLooks {
  /** The paths of it the call named, read against its folder; `""`: the design, a folder or a glob. */
  readonly named: ReadonlyArray<string>;
  readonly whole: ReadonlyArray<string>;
  readonly wholeAny: boolean;
  /** Shown in part, or changed where it stands. */
  readonly part: ReadonlyArray<string>;
  readonly partAny: boolean;
  /** Changed where it stands (`sed -i`, a script that reads and writes it, an edit, a patch). */
  readonly changed?: ReadonlyArray<string>;
}

interface Found {
  /** Every path of it the call named, read against its folder (`""`: the design itself). */
  named: Set<string>;
  whole: Set<string>;
  wholeAny: boolean;
  part: Set<string>;
  partAny: boolean;
  changed: Set<string>;
  /** Written whole by something of the call (a redirect, `tee`, `cp`/`mv` onto it, a script's own text). */
  wholly: Set<string>;
}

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
  // A conversation's copy of a design is that design: its agent looks at the design there.
  const found = designPathOf(at);
  return found === undefined ? null : { design: found.name, file: found.file.replace(/\/$/u, "") };
};

/** A shell word without its quotes. */
const unquote = (word: string) => word.replace(/^(['"])(.*)\1$/su, "$2");

/** Words of a simple command, quotes kept together, as the shell joins quoted and bare pieces. */
const wordsOf = (command: string): Array<string> =>
  [...command.matchAll(/(?:'[^']*'|"(?:\\.|[^"\\])*"|[^\s'"])+/gu)].map(([word]) => word);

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

/**
 * A script that names both ends of a page's body writes its own body: the page put in anew, never
 * changed where it stands, whatever it kept of the head (`replace('</body>', …)` names one end).
 */
const writesBody = (text: string) => /<body/u.test(text) && /<\/body>/u.test(text);

/**
 * A script file's words as a run of it gives them its arguments: `sys.argv[1]` (Node's
 * `process.argv[2]`) the run's first, quoted; a redirect is none.
 */
const withArgs = (body: string, args: ReadonlyArray<string>, node: boolean) =>
  args
    .filter((arg) => !/^(?:\d|&)?[<>]/u.test(arg))
    .reduce(
      (text, arg, at) =>
        text.replaceAll(
          node ? `process.argv[${String(at + 2)}]` : `sys.argv[${String(at + 1)}]`,
          JSON.stringify(unquote(arg)),
        ),
      body,
    );

/** A script with the helper files it runs (`exec(open('/tmp/put.py').read())`) put in their place, where their words are known. */
const withHelpers = (body: string, known: (name: string) => string | undefined): string =>
  body.replace(
    /exec\(\s*open\(\s*(['"])([^'"]+)\1\s*\)\.read\(\)\s*\)/gu,
    (whole, _, name: string) => {
      const helper = known(name);
      return helper === undefined ? whole : helper;
    },
  );

/** A script's statements: its lines, and the parts of a line `;` divides outside quotes. */
const statementsOf = (body: string): Array<string> =>
  body.split("\n").flatMap((line) => {
    const out = [""];
    let quote: string | null = null;
    for (const char of line) {
      if (quote !== null) {
        if (char === quote) quote = null;
      } else if (char === "'" || char === '"') quote = char;
      else if (char === ";") {
        out.push("");
        continue;
      }
      out[out.length - 1] += char;
    }
    return out.map((one) => one.trim()).filter((one) => one !== "");
  });

/** A call's arguments as written, split at its top-level commas. */
const argsOf = (text: string): Array<string> => {
  const out = [""];
  let depth = 0;
  let quote: string | null = null;
  for (const char of text) {
    if (quote !== null) {
      if (char === quote) quote = null;
    } else if (char === "'" || char === '"') quote = char;
    else if ("([{".includes(char)) depth++;
    else if (")]}".includes(char)) depth--;
    else if (char === "," && depth === 0) {
      out.push("");
      continue;
    }
    out[out.length - 1] += char;
  }
  return out.map((one) => one.trim());
};

/** The text inside the parentheses that open at `at` (just after the `(`). */
const insideAt = (text: string, at: number): string => {
  let depth = 1;
  let quote: string | null = null;
  for (let end = at; end < text.length; end++) {
    const char = text[end]!;
    if (quote !== null) {
      if (char === quote) quote = null;
    } else if (char === "'" || char === '"') quote = char;
    else if (char === "(") depth++;
    else if (char === ")" && --depth === 0) return text.slice(at, end);
  }
  return text.slice(at);
};

/**
 * What a Python or Node script does with pages, by one rule: a name carries where its value came
 * from. A path is a quoted name, `Path('…')` or a name given one (a loop's list gives it each);
 * `open(X, mode)` (with `with … as f`, or given to a name) a handle on X; a read of X (`.read()`,
 * `readlines()`, `read_text()`, `readFileSync(X)`) came from X, and a name given an expression that
 * holds what came from X came from X (the last giving rules). A write of X (`.write(e)`,
 * `writelines(e)`, `write_text(e)`, `writeFileSync(X, e)`) is in place where e holds what came from
 * X, else whole; one whole write of X makes it whole.
 */
const scriptUse = (body: string) => {
  const paths = new Map<string, Set<string>>();
  const from = new Map<string, Set<string>>();
  const handles = new Map<string, { readonly files: Set<string>; readonly write: boolean }>();
  const reads = new Set<string>();
  const onRead = new Set<string>();
  const whole = new Set<string>();
  const quoted = (text: string) => /^(['"`])(.*)\1$/su.exec(text.trim())?.[2];
  /** The pages a path's words name. */
  const pathOf = (text: string): Set<string> => {
    const word = text.trim();
    const literal =
      quoted(word) ?? /^(?:pathlib\.)?Path\(\s*(['"])([^'"]+)\1\s*\)$/u.exec(word)?.[2];
    if (literal !== undefined) return new Set([literal]);
    return new Set(paths.get(word) ?? []);
  };
  const modeOf = (args: ReadonlyArray<string>) =>
    quoted(args.find((arg) => /^mode\s*=/u.test(arg))?.replace(/^mode\s*=\s*/u, "") ?? "") ??
    (args[1] !== undefined && !args[1].includes("=") ? (quoted(args[1]) ?? "r") : "r");
  /** What an expression holds that came from a page: its names', and the reads in it. */
  const cameFrom = (text: string): Set<string> => {
    const out = new Set<string>();
    for (const [name, files] of from)
      if (new RegExp(`(^|[^\\w.])${name}\\b`, "u").test(text))
        for (const file of files) out.add(file);
    for (const match of text.matchAll(/\bopen\(/gu)) {
      const inner = insideAt(text, match.index + match[0].length);
      const rest = text.slice(match.index + match[0].length + inner.length + 1);
      if (/^\s*\.\s*read(?:lines)?\(/u.test(rest)) {
        const args = argsOf(inner);
        if (!/[wa]/u.test(modeOf(args))) for (const file of pathOf(args[0] ?? "")) out.add(file);
      }
    }
    for (const [, name, literal] of text.matchAll(
      /(?:(\w+)|(?:pathlib\.)?Path\(\s*['"]([^'"]+)['"]\s*\))\.read_(?:text|bytes)\(/gu,
    ))
      for (const file of literal !== undefined ? [literal] : pathOf(name!)) out.add(file);
    for (const [, name] of text.matchAll(/(\w+)\.read(?:lines)?\(/gu)) {
      const handle = handles.get(name!);
      if (handle !== undefined && !handle.write) for (const file of handle.files) out.add(file);
    }
    for (const match of text.matchAll(/\breadFileSync\(/gu))
      for (const file of pathOf(argsOf(insideAt(text, match.index + match[0].length))[0] ?? ""))
        out.add(file);
    for (const file of out) reads.add(file);
    return out;
  };
  const wrote = (files: Iterable<string>, text: string) => {
    const came = cameFrom(text);
    for (const file of files) (came.has(file) ? onRead : whole).add(file);
  };
  for (const raw of statementsOf(body)) {
    let line = raw.replace(/^(?:(?:const|let|var)\s+)/u, "");
    const loop = /^for\s+(\w+)\s+in\s+\[(.*)\]\s*:\s*(.*)$/u.exec(line);
    if (loop !== null) {
      paths.set(loop[1]!, new Set(argsOf(loop[2]!).flatMap((one) => [...pathOf(one)])));
      line = loop[3]!;
      if (line === "") continue;
    }
    const opened = /^with\s+open\((.*)\)\s+as\s+(\w+)\s*:\s*(.*)$/u.exec(line);
    if (opened !== null) {
      const args = argsOf(opened[1]!);
      handles.set(opened[2]!, {
        files: pathOf(args[0] ?? ""),
        write: /[wa]/u.test(modeOf(args)),
      });
      line = opened[3]!;
      if (line === "") continue;
    }
    // Writes: on a handle, on an open, on a path, by Node.
    for (const [, name, how] of line.matchAll(/(\w+)\.(write|writelines)\(/gu)) {
      const handle = handles.get(name!);
      if (handle?.write === true) {
        const at = line.indexOf(`${name}.${how}(`) + name!.length + how!.length + 2;
        wrote(handle.files, insideAt(line, at));
      }
    }
    for (const match of line.matchAll(/\bopen\(/gu)) {
      const inner = insideAt(line, match.index + match[0].length);
      const args = argsOf(inner);
      const after = match.index + match[0].length + inner.length + 1;
      const write = /^\s*\.\s*(?:write|writelines)\(/u.exec(line.slice(after));
      if (/[wa]/u.test(modeOf(args)) && write !== null)
        wrote(pathOf(args[0] ?? ""), insideAt(line, after + write[0].length));
    }
    for (const match of line.matchAll(
      /(?:(\w+)|(?:pathlib\.)?Path\(\s*['"]([^'"]+)['"]\s*\))\.write_(?:text|bytes)\(/gu,
    ))
      wrote(
        match[2] !== undefined ? [match[2]] : pathOf(match[1]!),
        insideAt(line, match.index + match[0].length),
      );
    for (const match of line.matchAll(/\bwriteFileSync\(/gu)) {
      const [target = "", text = ""] = argsOf(insideAt(line, match.index + match[0].length));
      wrote(pathOf(target), text);
    }
    // A name given: a path, a handle, or what came from pages (the last giving rules).
    const given = /^(\w+)\s*(\+)?=(?!=)\s*(.*)$/u.exec(line);
    if (given === null) {
      cameFrom(line);
      continue;
    }
    const [, name, add, value] = given as unknown as [string, string, string | undefined, string];
    const trimmed = value.trim();
    const opens = trimmed.startsWith("open(") ? insideAt(trimmed, 5) : null;
    if (opens !== null && opens.length + 6 === trimmed.length) {
      const args = argsOf(opens);
      handles.set(name, { files: pathOf(args[0] ?? ""), write: /[wa]/u.test(modeOf(args)) });
      continue;
    }
    const path = pathOf(value);
    if (
      path.size > 0 &&
      (quoted(value) !== undefined || /^(?:pathlib\.)?Path\(/u.test(value.trim()))
    )
      paths.set(name, path);
    const came = cameFrom(value);
    const before = add === undefined ? [] : [...(from.get(name) ?? [])];
    const now = new Set([...before, ...came]);
    if (now.size === 0) from.delete(name);
    else from.set(name, now);
  }
  const writes = new Set([...onRead, ...whole]);
  return {
    reads,
    writes,
    inPlace: writesBody(body)
      ? new Set<string>()
      : new Set([...onRead].filter((file) => !whole.has(file))),
  };
};

const note = (found: Map<string, Found>, design: string) => {
  const one = found.get(design) ?? {
    named: new Set<string>(),
    whole: new Set<string>(),
    wholeAny: false,
    part: new Set<string>(),
    partAny: false,
    changed: new Set<string>(),
    wholly: new Set<string>(),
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

/** The options of a prefix command that take the next word as their value. */
const VALUED: Readonly<Record<string, RegExp>> = {
  flock: /^(?:-w|-E|--wait|--timeout|--conflict-exit-code)$/u,
  env: /^(?:-u|--unset|-S|--split-string)$/u,
  timeout: /^(?:-s|-k|--signal|--kill-after)$/u,
  nice: /^(?:-n|--adjustment)$/u,
  stdbuf: /^(?:-i|-o|-e|--input|--output|--error)$/u,
};

/**
 * The command a stage runs, under whatever runs it on its behalf: `flock <lock>`, `env [NAME=value…]`,
 * `timeout <time>`, `nice`, `nohup`, `time`, `stdbuf`, and the shell's own `NAME=value` before it,
 * each with its options. What they run reads and writes as it would alone.
 */
const commandOf = (words: ReadonlyArray<string>): ReadonlyArray<string> => {
  let at = 0;
  for (;;) {
    const verb = words[at];
    if (verb === undefined) return [];
    if (/^[A-Za-z_]\w*=/u.test(verb)) {
      at += 1;
      continue;
    }
    if (!/^(?:flock|env|timeout|nice|nohup|time|stdbuf)$/u.test(verb)) return words.slice(at);
    at += 1;
    const valued = VALUED[verb];
    while (words[at]?.startsWith("-") === true) {
      at += valued?.test(words[at]!) === true ? 2 : 1;
    }
    // The lock's file, the time limit: one word before the command.
    if (verb === "flock" || verb === "timeout") at += 1;
    if (verb === "env") while (/^[A-Za-z_]\w*=/u.test(words[at] ?? "")) at += 1;
  }
};

/** A stage that lets no line of what it is given through to the agent: a count, a sum, a file. */
const silences = (stage: string) => {
  const [verb, ...args] = commandOf(wordsOf(stage));
  return (
    /^(wc|md5sum|shasum|sha\d*sum|cksum|true|:)$/u.test(verb ?? "") ||
    (verb === "grep" && args.some((arg) => /^-[a-zA-Z]*[clLq]/u.test(arg))) ||
    args.some((arg) => /^1?>>?(?!&)/u.test(arg))
  );
};

/** One shell command's looks, its `cd`s followed in order from `began`; the folder it ends in. */
/** A script file's name as a command gives it: where it stands, or its words where a name is a variable's. */
const scriptKey = (cwd: string | undefined, word: string) => {
  const name = unquote(word);
  return name.includes("$") || (cwd === undefined && !name.startsWith("/"))
    ? name
    : NodePath.posix.resolve(cwd ?? "/", name);
};

/** A script file by its name: `.py`, `.mjs`, `.js`, `.cjs`. */
const SCRIPT_FILE = /\.(?:py|mjs|cjs|js)$/u;

const shellLooks = (
  text: string,
  began: string | undefined,
  found: Map<string, Found>,
  /** Script files earlier calls of its conversation wrote, by `scriptKey`: their words. */
  earlier: ReadonlyMap<string, string>,
  /**
   * Script files this call writes by heredoc, by `scriptKey`, filled here; null for one it writes
   * any other way after (`sed -i`, a redirect, `cp`, a script's write): its words are not known.
   */
  scripts: Map<string, string | null>,
) => {
  const { run, bodies } = heredocs(text);
  let cwd = began;
  /** A script file's words, as this call left them, else as earlier calls did. */
  const known = (key: string) =>
    scripts.has(key) ? (scripts.get(key) ?? undefined) : earlier.get(key);
  /** A script file written here any other way than by a heredoc: its words not known now. */
  const forget = (word: string) => {
    if (SCRIPT_FILE.test(unquote(word))) scripts.set(scriptKey(cwd, word), null);
  };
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
  /** A file something of it writes whole: never one it changed where it stands. */
  const wholly = (name: string) => {
    const where = inDesign(cwd, unquote(name));
    if (where === null || where.file === "" || GLOB.test(where.file)) return;
    note(found, where.design).wholly.add(where.file);
  };
  /** A file it changed where it stands: its write was made on what the file held. */
  const inPlace = (name: string) => {
    const where = inDesign(cwd, unquote(name));
    if (where === null || where.file === "" || GLOB.test(where.file)) return;
    const one = note(found, where.design);
    one.part.add(where.file);
    one.changed.add(where.file);
  };
  const files = (args: ReadonlyArray<string>) =>
    args.flatMap((arg) => {
      const loop = /^"?\$\{?(\w+)\}?"?$/u.exec(arg);
      if (loop !== null) return loops.get(loop[1]!) ?? [];
      // A redirect is no file of the verb.
      return arg.startsWith("-") || arg.includes("$") || /^(?:\d|&)?[<>]/u.test(arg) ? [] : [arg];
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
    const [verb, ...args] = commandOf(words);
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
    /** The script files this stage writes by heredoc: no other write of them here. */
    const byHeredoc = new Set<string>();
    // A script file a heredoc writes (`cat > /tmp/e.py <<'E'`, `>>` adds to it): its words, for a
    // run of it in this call or a later one of the turn.
    if (verb === "cat" && /<<-?\s*['"]?[A-Za-z_]/u.test(piece))
      for (const [at, word] of words.entries()) {
        const to = /^>(>?)(.*)$/u.exec(word);
        const target = to === null ? undefined : to[2] === "" ? words[at + 1] : to[2];
        if (target === undefined || !SCRIPT_FILE.test(unquote(target))) continue;
        const key = scriptKey(cwd, target);
        const body = bodies[heredoc] ?? "";
        byHeredoc.add(target);
        scripts.set(key, to![1] === ">" ? `${known(key) ?? ""}\n${body}` : body);
      }
    // A redirect onto a file (`>`, never `>>`) writes it whole, as `tee` without `-a` and the
    // target of `cp`, `mv` or `install` do.
    for (const [at, word] of words.entries()) {
      const to = /^(?:\d|&)?>(?![>&])(.*)$/u.exec(word);
      if (to === null) continue;
      const target = to[1] === "" ? words[at + 1] : to[1];
      if (target !== undefined) wholly(target);
    }
    // A script file written any other way than by a heredoc here (`>`, `>>`, `tee`, `cp`, `mv`)
    // is one whose words are not known any more.
    for (const [at, word] of words.entries()) {
      const to = /^(?:\d|&)?>>?(?!&)(.*)$/u.exec(word);
      const target = to === null ? undefined : to[1] === "" ? words[at + 1] : to[1];
      if (target !== undefined && !byHeredoc.has(target)) forget(target);
    }
    if (verb === "tee" && !args.some((arg) => /^-[a-zA-Z]*a/u.test(arg)))
      for (const file of files(args)) wholly(file);
    if (verb === "tee") for (const file of files(args)) forget(file);
    if (/^(cp|mv|install)$/u.test(verb)) {
      const target = files(args).at(-1);
      if (target !== undefined) wholly(target);
      for (const file of verb === "mv" ? files(args) : target === undefined ? [] : [target])
        forget(file);
    }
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
    else if (
      (verb === "sed" || verb === "perl") &&
      args.some((arg) => /^-[a-zA-Z0-9]*i/u.test(arg))
    ) {
      // Changed where it stands: its script (sed's first word, perl's after `-e`) is no file, nor
      // BSD sed's empty suffix.
      const at = verb === "perl" ? args.findIndex((arg) => /^-[a-zA-Z]*e$/u.test(arg)) + 1 : -1;
      const words = args.filter((arg, index) => index !== at && unquote(arg) !== "");
      const script = verb === "sed" ? words.find((arg) => !arg.startsWith("-")) : undefined;
      const said = verb === "sed" ? script : args[at];
      for (const file of files(words.filter((arg) => arg !== script))) {
        forget(file);
        if (writesBody(said ?? "")) wholly(file);
        else inPlace(file);
      }
    } else if (
      verb === "sed" &&
      args.includes("-n") &&
      !args.some((arg) => /^-[a-zA-Z]*i/u.test(arg))
    ) {
      const script = args.find((arg) => !arg.startsWith("-"));
      if (script !== undefined)
        for (const name of files(args.filter((arg) => arg !== script)))
          shown(name, /^p$/u.test(unquote(script)));
    } else if (verb === "head" || verb === "tail")
      for (const file of files(args)) shown(file, false);
    else if (verb === "grep" && !args.some((arg) => /^-[a-zA-Z]*[clLq]/u.test(arg))) {
      const [, ...names] = args.filter((arg) => !arg.startsWith("-"));
      for (const file of files(names)) shown(file, false);
    } else if (/^python3?$/u.test(verb) || verb === "node") {
      // A script, given by heredoc, by `-c`/`-e`, or by a file this call or an earlier one of the
      // turn wrote (its words as written, never the disk), names the pages it opens, to read or
      // write; one it writes with what it read of it it changes where it stands, any other it
      // writes whole. A file of a script not written so says nothing.
      const inline = args.findIndex((arg) => /^-[ce]$/u.test(arg));
      const at = args.findIndex((arg) => !arg.startsWith("-") && !arg.startsWith("<"));
      const file = inline < 0 && at >= 0 ? scriptKey(cwd, args[at]!) : undefined;
      const body =
        inline >= 0
          ? unquote(args[inline + 1] ?? "")
          : file === undefined
            ? (bodies[heredoc] ?? "")
            : known(file) === undefined
              ? undefined
              : withArgs(known(file)!, args.slice(at + 1), verb === "node");
      if (body === undefined) continue;
      const {
        reads,
        writes,
        inPlace: changed,
      } = scriptUse(withHelpers(body, (name) => known(scriptKey(cwd, name))));
      for (const file of [...reads, ...writes]) {
        const where = inDesign(cwd, file);
        if (where !== null) note(found, where.design).named.add(where.file);
      }
      for (const file of writes) {
        forget(file);
        if (changed.has(file)) inPlace(file);
        else wholly(file);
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
  /** Script files earlier calls of its turn wrote, by name: their words (`scripts` of those). */
  earlier: ReadonlyMap<string, string> = new Map(),
): {
  readonly looks: ReadonlyMap<string, DesignLooks>;
  readonly leftIn: string | undefined;
  /**
   * The script files this call wrote by heredoc, by name: their words, for a later run; null for
   * one it wrote any other way (its words forgotten).
   */
  readonly scripts: ReadonlyMap<string, string | null>;
} => {
  const found = new Map<string, Found>();
  const scripts = new Map<string, string | null>();
  const cwd = use?.cwd ?? (use?.carried === true ? began : undefined);
  const leftIn =
    use?.shell === undefined ? cwd : shellLooks(use.shell, cwd, found, earlier, scripts);
  for (const file of [
    ...(use?.read ?? []).map(({ path }) => path),
    ...(use?.edited ?? []),
    ...(use?.written ?? []),
    ...(use?.removed ?? []),
  ]) {
    const where = inDesign(cwd, file);
    if (where !== null) note(found, where.design).named.add(where.file);
  }
  // A script file an edit or a write tool changes: its words not known any more.
  for (const file of [...(use?.edited ?? []), ...(use?.written ?? []), ...(use?.removed ?? [])])
    if (SCRIPT_FILE.test(file)) scripts.set(scriptKey(cwd, file), null);
  for (const file of use?.written ?? []) {
    const where = inDesign(cwd, file);
    if (where !== null && where.file !== "") note(found, where.design).wholly.add(where.file);
  }
  // Changed where it stood by an edit or a patch: made on what it held.
  for (const file of use?.edited ?? []) {
    const where = inDesign(cwd, file);
    if (where !== null && where.file !== "") {
      const one = note(found, where.design);
      one.part.add(where.file);
      one.changed.add(where.file);
    }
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
  for (const text of [...(use?.shell === undefined ? [] : [use.shell]), ...stringsOf(said)])
    for (const match of text.matchAll(SCREEN_ADDRESS)) {
      const [design, screen] =
        match[1] !== undefined ? [match[1], match[2]!] : [match[4]!, match[3]!];
      // The address names the design as the canvas's tools do, by any of its ways (`designNamed`).
      const named = decodeURIComponent(design);
      const one = note(found, designNamed(named) ?? named);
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
        // A file the call also wrote whole is no change in place: the whole write rules.
        changed: [...one.changed].filter((file) => !one.wholly.has(file)),
      },
    ]),
  );
  return { looks, leftIn: use?.carried === true ? leftIn : undefined, scripts };
};
