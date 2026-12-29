/**
 * The files a Claude call writes, read from its input as it streams: a `Write`'s `file_path` and
 * `content`, a `Bash` command's heredocs into a file (`cat > page.html <<'E'`). What the call has
 * written so far of each, decoded as far as it is whole. Pure; the driver tells it as
 * `FilesBeingWritten` (`spi/filesBeingWritten.ts`).
 */

/** A file a call writes, as far as its input has come. */
export interface FileSoFar {
  /** As the call names it: absolute, or relative to `cwd`. */
  readonly path: string;
  /**
   * Where the command stands when it writes it, by its own `cd`s before it, folded in order: an
   * absolute folder, one relative to where its shell stood as the command began, or null for that
   * folder itself. A file after a `cd` to somewhere not known (`cd`, `cd -`, `cd ~`, a variable)
   * is not told at all.
   */
  readonly cwd: string | null;
  readonly text: string;
  /** Its text is whole: the string closed, the heredoc's end line came. */
  readonly done: boolean;
}

const ESCAPES: Readonly<Record<string, string>> = {
  '"': '"',
  "\\": "\\",
  "/": "/",
  b: "\b",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "\t",
};

/**
 * A JSON string's value from just after its opening quote, decoded as far as it is whole: an
 * escape cut off at the end waits for its rest.
 */
export function jsonStringSoFar(json: string, from: number): { text: string; done: boolean } {
  let text = "";
  let at = from;
  while (at < json.length) {
    const quote = json.indexOf('"', at);
    const slash = json.indexOf("\\", at);
    if (slash === -1 || (quote !== -1 && quote < slash)) {
      if (quote === -1) return { text: text + json.slice(at), done: false };
      return { text: text + json.slice(at, quote), done: true };
    }
    text += json.slice(at, slash);
    const kind = json[slash + 1];
    if (kind === undefined) return { text, done: false };
    if (kind === "u") {
      const hex = json.slice(slash + 2, slash + 6);
      if (hex.length < 4) return { text, done: false };
      text += String.fromCharCode(Number.parseInt(hex, 16));
      at = slash + 6;
      continue;
    }
    text += ESCAPES[kind] ?? kind;
    at = slash + 2;
  }
  return { text, done: false };
}

/** A top-level string member of a JSON object as far as it has come; null before it begins. */
function memberSoFar(json: string, key: string): { text: string; done: boolean } | null {
  const start = new RegExp(`"${key}"\\s*:\\s*"`, "u").exec(json);
  return start === null ? null : jsonStringSoFar(json, start.index + start[0].length);
}

/** A file a shell writes: `cat > path <<'TAG'`, `cat <<'TAG' > path`, `tee path <<TAG`. */
const HEREDOC =
  /(?:^|[\s;&|(])(?:cat\s*>>?\s*(['"]?)([^\s'";&|<>]+)\1\s*<<-?\s*(['"]?)([A-Za-z_]\w*)\3|cat\s*<<-?\s*(['"]?)([A-Za-z_]\w*)\5\s*>>?\s*(['"]?)([^\s'";&|<>]+)\7|tee\s+(?:-a\s+)?(['"]?)([^\s'";&|<>]+)\9\s*<<-?\s*(['"]?)([A-Za-z_]\w*)\11)[^\n]*\n/gu;
const CD = /(?:^|[\s;&|(])cd(?:[ \t]+(['"]?)([^\s'";&|()]+)\1)?(?=[ \t]*(?:[;&|\n)]|$))/gmu;

/**
 * Where `cd`s in `text` leave a command that stood at `from` (null: where its shell stood; a
 * relative folder: from there); undefined: somewhere not known.
 */
const cdsIn = (text: string, from: string | null | undefined): string | null | undefined => {
  let at = from;
  CD.lastIndex = 0;
  for (const cd of text.matchAll(CD)) {
    const to = cd[2];
    if (to === undefined || /^[-~]|\$/u.test(to)) at = undefined;
    else if (to.startsWith("/")) at = to;
    else if (at !== undefined) at = at === null ? to : `${at}/${to}`;
  }
  return at;
};

/** The heredocs of a shell command into files, in order, each as far as the command has come. */
export function heredocsSoFar(command: string): ReadonlyArray<FileSoFar> {
  const files: FileSoFar[] = [];
  HEREDOC.lastIndex = 0;
  /** Where the command stands, by its `cd`s outside the heredocs read so far. */
  let cwd: string | null | undefined = null;
  let read = 0;
  for (;;) {
    const match = HEREDOC.exec(command);
    if (match === null) break;
    const path = match[2] ?? match[8] ?? match[10]!;
    const tag = match[4] ?? match[6] ?? match[12]!;
    const begins = match.index + match[0].length;
    cwd = cdsIn(command.slice(read, match.index + 1), cwd);
    const end = new RegExp(`^\\t*${tag}[ \\t]*$`, "mu").exec(command.slice(begins));
    const text = end === null ? command.slice(begins) : command.slice(begins, begins + end.index);
    if (cwd !== undefined || path.startsWith("/"))
      files.push({
        path,
        cwd: path.startsWith("/") ? null : (cwd ?? null),
        text: end === null ? text : text.replace(/\n$/u, ""),
        done: end !== null,
      });
    if (end === null) break;
    read = begins + end.index + end[0].length;
    HEREDOC.lastIndex = read;
  }
  return files;
}

/** The files a call writes, as far as its streamed input has come; none for any other call. */
export function filesSoFar(toolName: string, inputJson: string): ReadonlyArray<FileSoFar> {
  if (toolName === "Write") {
    const path = memberSoFar(inputJson, "file_path");
    if (path === null || !path.done) return [];
    const content = memberSoFar(inputJson, "content");
    return content === null ? [] : [{ path: path.text, cwd: null, ...content }];
  }
  if (toolName === "Bash") {
    const command = memberSoFar(inputJson, "command");
    return command === null ? [] : heredocsSoFar(command.text);
  }
  return [];
}
