import { isMacPlatform } from "./lib/utils";

type TerminalLinkKind = "url" | "path";

interface TerminalLinkMatch {
  kind: TerminalLinkKind;
  text: string;
  start: number;
  end: number;
}

export interface TerminalBufferLineLike {
  readonly isWrapped?: boolean;
  translateToString(trimRight?: boolean): string;
}

interface WrappedTerminalLinkLineSegment {
  bufferLineNumber: number;
  text: string;
  startIndex: number;
  endIndex: number;
}

interface WrappedTerminalLinkLine {
  text: string;
  segments: ReadonlyArray<WrappedTerminalLinkLineSegment>;
}

// Typographic quotes delimit links, except for ’ between letters or digits.
const LINK_CHAR = /(?:[^\s"'`<>“”‘’«»„‟‹›]|(?<=[\p{L}\p{N}])’(?=[\p{L}\p{N}]))/u.source;
const URL_PATTERN = new RegExp(String.raw`https?://${LINK_CHAR}+`, "giu");
// A bare path keeps the characters of package managers and route folders: `node_modules/@types/x`,
// pnpm's `.pnpm/@scope+pkg@1.2.3`, TanStack's `$postId.tsx` and Unicode names such as `src/文档/a.ts`.
// A `+` only joins names, as in `@scope+pkg`; one in front is a diff's mark.
const BARE_CHAR = String.raw`[\p{L}\p{M}\p{N}._$@+-]`;
const BARE_FIRST_CHAR = String.raw`[\p{L}\p{M}\p{N}._$@-]`;
// Next.js names a folder `[slug]`, `[...slug]` or `[[...slug]]`, a route group `(marketing)` and an
// intercepting route `(..)photo`. A group must be a whole folder so a call such as `a/fn(x)` is not.
const BARE_SEGMENT = String.raw`\/(?:\(\.{1,3}\))*(?:${BARE_CHAR}|\[{1,2}[\p{L}\p{M}\p{N}._-]+\]{1,2}|\([\p{L}\p{M}\p{N}._,-]+\)(?=\/))+`;
// A rooted path starts where a path can, never inside a word or after `)` or `}`: in
// `node_modules/@types/x` or `app/(marketing)/x` the `/` is no root, and opening it as one names
// another file. A diff's `+` and a log's `[ERROR]` may stand right before one.
const ROOT_BOUNDARY = String.raw`(?<![\p{L}\p{M}\p{N}._$@~)}\\/-])`;
// A bare path starts at a segment boundary so hover detection never rescans a run's suffixes; a
// `+` there, as a diff's mark, stands before it.
const IN_WORD = String.raw`[\p{L}\p{M}\p{N}._$@+~)\]}\\/-]`;
const BARE_BOUNDARY = String.raw`(?:(?<!${IN_WORD})|(?<=(?<!${IN_WORD})\+))`;
// A bare `name.ext` needs `:line:col` or a `(line,col)` location before `: error TS…`, so prose and
// `host:port` stay text.
const FILE_PATH_PATTERN = new RegExp(
  String.raw`${ROOT_BOUNDARY}(?:~\/|\.{1,2}\/|\/)${LINK_CHAR}+|(?<![\w.-])[A-Za-z]:[\\/]${LINK_CHAR}+|\\\\${LINK_CHAR}+|${BARE_BOUNDARY}${BARE_FIRST_CHAR}${BARE_CHAR}*(?:(?:${BARE_SEGMENT})+|\.\p{L}[\p{L}\p{M}\p{N}_-]*(?=:\d+:\d|\(\d+,\d+\):\s+(?:error|warning) TS\d+:))(?:(?::\d+){1,2}|\(\d+,\d+\)(?=:\s+(?:error|warning) TS\d+:))?`,
  "gu",
);
// The `(line)` or `(line,col)` that PHP frames (`#0 /app/Kernel.php(12): …`), MSBuild and tsc put
// after a file name, read as a position when a colon follows it.
const PARENTHESIZED_POSITION_PATTERN = /(?<=\.[\p{L}\p{N}_-]+)\((\d+)(?:,(\d+))?\)$/u;
// The text that grep, ripgrep and Ruby frames put after `path:line:`, as in `./a.js:12:function`.
const POSITION_BEFORE_TEXT_PATTERN = /^.+?(?::\d+){1,2}(?=:\D)/u;
// The line that PHP (`in /a.php on line 3`) and Python (`File "/a.py", line 12`) name after a path.
const LINE_AFTER_PATH_PATTERN = /(?: on line |", line )(\d+)\b/uy;
// The ` 5:0-30` that webpack and Rspack put after the module in `ERROR in ./src/a.js 5:0-30`; its
// columns count from 0, so only the line is read.
const WEBPACK_POSITION_AFTER_PATH_PATTERN = / (\d+):\d+(?:-\d+(?::\d+)?)?\s*$/uy;
const WEBPACK_MODULE_PREFIX_PATTERN = /^(?:ERROR|WARNING) in $/u;
// An HTTP request's target, as in `GET /api/users?id=1 200`, names a route, not a file.
const REQUEST_ROUTE_PATTERN =
  /(?<![^\s"'`])(?:GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS|CONNECT|TRACE)\s+["'`]?\/\S*/gu;
// The tail of `redis://host:6379/0` is not a path; a `file://` URL is one link to its file. A
// one-letter scheme stays a drive, a diff's `+` or `-` may lead, and the lookbehind keeps runs
// from being rescanned at every suffix.
const SCHEME_URL_PATTERN = new RegExp(
  String.raw`(?<![A-Za-z\d_+.\\/-])[+-]?[A-Za-z][A-Za-z\d+.-]+:\/\/${LINK_CHAR}+`,
  "gu",
);
// The tail of an SCP-style Git remote such as `git@github.com:acme/widgets.git` is not a path.
// Only a path wholly inside the tail is dropped, so `src/contact@support.vue:12:3` keeps its link.
const SCP_REMOTE_PATTERN = /(?<![\w.@-])[\w.-]+@[\w.-]+:[^\s"'`<>]+/gu;
// A trailing colon goes too: compilers end `file:line:col:` with one, and logs `GET <url>: 404`.
// The lookbehind takes the whole run at once, so a long run is not rescanned at every suffix.
const TRAILING_PUNCTUATION_PATTERN = /(?<![.,;:!?…])[.,;:!?…]+$/;
const SENTENCE_PUNCTUATION_RUN = /[.,;:!?…]*/uy;
// CJK Symbols and Punctuation, Halfwidth and Fullwidth Forms, and the Arabic-script comma,
// semicolon, question mark and full stop.
const SCRIPT_PUNCTUATION = /(?=[\u3000-\u303f\uff00-\uffef،؛؟۔])[\p{P}\p{S}]/u;

const OPENER_BY_CLOSER = new Map([
  [")", "("],
  ["]", "["],
  ["}", "{"],
]);
const OPENERS = new Set(OPENER_BY_CLOSER.values());

// A link that is ASCII up to such a mark ends there; Unicode before it may make the mark part
// of the link, as in `https://example.com/文档。`.
function scriptPunctuationAfterAscii(text: string): number {
  const index = text.search(/[^!-~]/u);
  return index > 0 && SCRIPT_PUNCTUATION.test(text.charAt(index)) ? index : -1;
}

function trimClosingDelimiters(rawValue: string, emphasis: string): string {
  const stop = scriptPunctuationAfterAscii(rawValue);
  const value = stop > 0 ? rawValue.slice(0, stop) : rawValue;
  const unpunctuated = value.replace(TRAILING_PUNCTUATION_PATTERN, "");
  // Only the marks that close `**https://example.com**` go; `https://example.com/?q=*` keeps its own.
  const closesEmphasis = emphasis.length > 0 && unpunctuated.endsWith(emphasis);
  const output = closesEmphasis
    ? unpunctuated.slice(0, -emphasis.length).replace(TRAILING_PUNCTUATION_PATTERN, "")
    : unpunctuated;
  if (output.length === 0) return output;
  // A closer with no opener before it belongs to a wrapper, so `a)b(c)` keeps its balanced `(c)`.
  // One pass: hover detection runs this every frame.
  const depth = new Map<string, number>();
  const unmatched = new Set<number>();
  for (let index = 0; index < output.length; index += 1) {
    const char = output.charAt(index);
    const open = OPENER_BY_CLOSER.get(char);
    if (open === undefined) {
      if (OPENERS.has(char)) depth.set(char, (depth.get(char) ?? 0) + 1);
    } else if ((depth.get(open) ?? 0) > 0) depth.set(open, (depth.get(open) ?? 0) - 1);
    else unmatched.add(index);
  }
  let end = output.length;
  // Walk the suffix so mixed wrappers such as `[(url)]` peel from the outside in. Peeling a
  // closer can expose sentence punctuation, as in `(see (https://example.com/docs).)`.
  while (
    end > 0 &&
    (unmatched.has(end - 1) || TRAILING_PUNCTUATION_PATTERN.test(output.charAt(end - 1)))
  ) {
    end -= 1;
  }
  const peeled = output.slice(0, end);
  // It can also expose the closing marks, as in `(**https://example.com**)`, if none went yet.
  return !closesEmphasis && end < output.length && emphasis.length > 0 && peeled.endsWith(emphasis)
    ? trimClosingDelimiters(peeled.slice(0, -emphasis.length), "")
    : peeled;
}

// The marks that open `**see (https://example.com)**` and are still open at a link. A run opens
// only after a space or opening bracket, as in Markdown, so `src/*.ts` and `2*3` do not; a run
// after text closes the open run of the same length. Code spans hold no emphasis. The reader
// walks the line once for links asked in ascending order: hover runs this on every frame.
function openingEmphasisReader(line: string): (start: number) => string {
  const spans = Array.from(line.matchAll(/`[^`]*`/gu), (span) => ({
    start: span.index,
    end: span.index + span[0].length,
  }));
  const spanStarts = new Set(spans.map((span) => span.start));
  const spanEnds = new Set(spans.map((span) => span.end));
  // A code span reads as spaces around the runs beside it.
  const charAt = (index: number) =>
    spanEnds.has(index + 1) || spanStarts.has(index) ? " " : line.charAt(index);
  const runs = line.matchAll(/\*+/gu);
  let run = runs.next();
  let runSpan = 0;
  let startSpan = 0;
  const open: string[] = [];
  return (start) => {
    for (; !run.done && run.value.index < start; run = runs.next()) {
      const { 0: marks, index } = run.value;
      while (runSpan < spans.length && spans[runSpan]!.end <= index) runSpan += 1;
      if (runSpan < spans.length && spans[runSpan]!.start <= index) continue;
      const before = charAt(index - 1);
      const after = charAt(index + marks.length);
      if (/^[\s([{]?$/u.test(before)) {
        if (after !== "" && !/\s/u.test(after)) open.push(marks);
      } else if (open.at(-1) === marks) open.pop();
    }
    // A backtick opened before the link and closed after it puts the link in a code span.
    while (startSpan < spans.length && spans[startSpan]!.end <= start) startSpan += 1;
    if (startSpan < spans.length && spans[startSpan]!.start < start) return "";
    return open.at(-1) ?? "";
  };
}

// Blanks the `](` that ends a Markdown label so a URL in the label stops there. Same length, so
// match offsets still index `line`; a `[` inside a URL (`?q[0]=1`) does not open a label.
function separateMarkdownLinkDestinations(line: string): string {
  if (!line.includes("](")) return line;
  const labelOpeners: boolean[] = [];
  let inUrl = false;
  return line.replace(/\\[\\[\]]|\[|\]\(?|https?:\/\/|[\s"'`<>]+/giu, (token) => {
    if (token === "[") {
      labelOpeners.push(!inUrl);
    } else if (token.startsWith("]")) {
      if (labelOpeners.pop() && token === "](") {
        inUrl = false;
        return "  ";
      }
    } else if (!token.startsWith("\\")) {
      inUrl = isTerminalUrl(token);
    }
    return token;
  });
}

interface TextSpan {
  start: number;
  end: number;
}

// Candidates come from one scan, so they ascend and never overlap one another: one pass over the
// taken spans, sorted, finds every collision. Hover detection runs this on every frame.
function collectMatches(
  line: string,
  kind: TerminalLinkKind,
  candidates: Iterable<Pick<RegExpExecArray, 0 | "index">>,
  taken: ReadonlyArray<TextSpan>,
): TerminalLinkMatch[] {
  const matches: TerminalLinkMatch[] = [];
  const spans = taken.toSorted((a, b) => a.start - b.start);
  let nextSpan = 0;
  let takenEnd = 0;
  let openingEmphasisAt: ((start: number) => string) | null = null;

  for (const rawMatch of candidates) {
    const raw = rawMatch[0];
    const start = rawMatch.index;
    if (raw.length === 0) continue;

    let emphasisStart = start;
    while (line.charAt(emphasisStart - 1) === "*") emphasisStart -= 1;
    const emphasis = line.slice(emphasisStart, start);
    const trimmed = trimClosingDelimiters(
      raw,
      emphasis ||
        (raw.includes("*") ? (openingEmphasisAt ??= openingEmphasisReader(line))(start) : ""),
    );
    if (trimmed.length === 0) continue;
    if (kind === "path" && isTerminalUrl(trimmed)) continue;
    // A glob names no file: `src/**/a.ts` and `**/dist/a.js` link neither `/a.ts` nor
    // `/dist/a.js`, nor themselves.
    if (
      kind === "path" &&
      (/[*?]/u.test(trimmed) ||
        (emphasis.length > 0 &&
          !wrapsInEmphasis(line, emphasisStart, start, start + trimmed.length)))
    ) {
      continue;
    }

    const located =
      kind === "path"
        ? locatePath(line, start, trimmed)
        : { text: trimmed, length: trimmed.length };
    const end = start + located.length;
    while (nextSpan < spans.length && spans[nextSpan]!.start < end) {
      takenEnd = Math.max(takenEnd, spans[nextSpan]!.end);
      nextSpan += 1;
    }
    if (takenEnd > start) continue;

    matches.push({ kind, text: located.text, start, end });
  }

  return matches;
}

// The position a tool prints around a path, read into the `path:line[:col]` the Files tab opens.
// The link spans the path and its own position, never the text after it.
function locatePath(line: string, start: number, path: string): { text: string; length: number } {
  const cut = POSITION_BEFORE_TEXT_PATTERN.exec(path)?.[0];
  if (cut !== undefined) return { text: cut, length: cut.length };
  const end = start + path.length;
  if (line.charAt(end) === ":") {
    const text = path.replace(PARENTHESIZED_POSITION_PATTERN, (_, row: string, column?: string) =>
      column === undefined ? `:${row}` : `:${row}:${column}`,
    );
    if (text !== path) return { text, length: path.length };
  }
  // A path with its own position takes no other.
  if (/:\d+$/u.test(path)) return { text: path, length: path.length };
  LINE_AFTER_PATH_PATTERN.lastIndex = end;
  WEBPACK_POSITION_AFTER_PATH_PATTERN.lastIndex = end;
  const row =
    LINE_AFTER_PATH_PATTERN.exec(line)?.[1] ??
    (start <= "WARNING in ".length && WEBPACK_MODULE_PREFIX_PATTERN.test(line.slice(0, start))
      ? WEBPACK_POSITION_AFTER_PATH_PATTERN.exec(line)?.[1]
      : undefined);
  return { text: row === undefined ? path : `${path}:${row}`, length: path.length };
}

// Marks right before a path are emphasis only when they open after a space or an opening bracket
// and the same marks close right after the path, maybe past sentence punctuation, as in
// `**/app/a.ts**` and `(**/app/a.ts**).`; otherwise they belong to a glob.
function wrapsInEmphasis(line: string, emphasisStart: number, start: number, end: number): boolean {
  if (!/^[\s([{]?$/u.test(line.charAt(emphasisStart - 1))) return false;
  SENTENCE_PUNCTUATION_RUN.lastIndex = end;
  const punctuation = SENTENCE_PUNCTUATION_RUN.exec(line)?.[0].length ?? 0;
  return line.startsWith(line.slice(emphasisStart, start), end + punctuation);
}

function isWindowsAbsolutePath(value: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(value) || value.startsWith("\\\\");
}

function isAbsolutePath(value: string): boolean {
  return value.startsWith("/") || isWindowsAbsolutePath(value);
}

function isWindowsPathStyle(value: string): boolean {
  return isWindowsAbsolutePath(value) || /[A-Za-z]:\\/.test(value);
}

function joinPath(base: string, next: string, separator: "/" | "\\"): string {
  const cleanBase = base.replace(/[\\/]+$/, "");
  if (separator === "\\") {
    return `${cleanBase}\\${next.replaceAll("/", "\\")}`;
  }
  return `${cleanBase}/${next.replace(/^\/+/, "")}`;
}

// Collapses `.` and `..` the way the filesystem reads them, so `../web/a.ts` from `/var/www/api`
// is `/var/www/web/a.ts`, and a link names one file one way. `..` stops at the root.
function normalizeDotSegments(path: string, separator: "/" | "\\"): string {
  const root = /^(?:\\\\[^\\/]+[\\/][^\\/]+|[A-Za-z]:)?[\\/]/u.exec(path)?.[0];
  if (root === undefined) return path;
  const segments: string[] = [];
  for (const segment of path.slice(root.length).split(/[\\/]/u)) {
    if (segment === "..") segments.pop();
    else if (segment !== "." && segment !== "") segments.push(segment);
  }
  const trailing = /[\\/]$/u.test(path) && segments.length > 0 ? separator : "";
  return `${root}${segments.join(separator)}${trailing}`;
}

function inferHomeFromCwd(cwd: string): string | undefined {
  const posixUser = cwd.match(/^\/Users\/([^/]+)/);
  if (posixUser?.[1]) {
    return `/Users/${posixUser[1]}`;
  }

  const posixHome = cwd.match(/^\/home\/([^/]+)/);
  if (posixHome?.[1]) {
    return `/home/${posixHome[1]}`;
  }

  const windowsUser = cwd.match(/^([A-Za-z]:\\Users\\[^\\]+)/);
  if (windowsUser?.[1]) {
    return windowsUser[1];
  }

  return undefined;
}

export function splitPathAndPosition(value: string): {
  path: string;
  line: string | undefined;
  column: string | undefined;
} {
  let path = value;
  let column: string | undefined;
  let line: string | undefined;

  const columnMatch = path.match(/:(\d+)$/);
  if (!columnMatch?.[1]) {
    return { path, line: undefined, column: undefined };
  }

  column = columnMatch[1];
  path = path.slice(0, -columnMatch[0].length);

  const lineMatch = path.match(/:(\d+)$/);
  if (lineMatch?.[1]) {
    line = lineMatch[1];
    path = path.slice(0, -lineMatch[0].length);
  } else {
    line = column;
    column = undefined;
  }

  return { path, line, column };
}

export function extractTerminalLinks(line: string): TerminalLinkMatch[] {
  const separatedLine = separateMarkdownLinkDestinations(line);
  const urlMatches = collectMatches(line, "url", separatedLine.matchAll(URL_PATTERN), []);
  const schemes = Array.from(separatedLine.matchAll(SCHEME_URL_PATTERN), (match) => {
    const mark = /^[+-]/u.test(match[0]) ? 1 : 0;
    return { 0: match[0].slice(mark), index: match.index + mark };
  });
  // A `file://` URL keeps its host, so `resolveTerminalLinkTarget` opens only this Mate's files.
  const fileUrlMatches = collectMatches(
    line,
    "path",
    schemes.filter((scheme) => /^file:\/\//iu.test(scheme[0])),
    urlMatches,
  );
  const nonPathSpans = Array.from(
    [...line.matchAll(REQUEST_ROUTE_PATTERN), ...schemes],
    (match): TextSpan => ({ start: match.index, end: match.index + match[0].length }),
  );
  const remoteTails = Array.from(line.matchAll(SCP_REMOTE_PATTERN), (match): TextSpan => ({
    start: match.index + match[0].indexOf(":") + 1,
    end: match.index + match[0].length,
  }));
  // Both ascend by start, so one pass finds the tail a path sits wholly inside.
  let nextTail = 0;
  let tailEnd = -1;
  const pathMatches = collectMatches(line, "path", line.matchAll(FILE_PATH_PATTERN), [
    ...urlMatches,
    ...nonPathSpans,
  ]).filter((match) => {
    while (nextTail < remoteTails.length && remoteTails[nextTail]!.start <= match.start) {
      tailEnd = Math.max(tailEnd, remoteTails[nextTail]!.end);
      nextTail += 1;
    }
    return tailEnd < match.end;
  });
  return [...urlMatches, ...fileUrlMatches, ...pathMatches].toSorted((a, b) => a.start - b.start);
}

export function isTerminalUrl(value: string): boolean {
  return /^https?:\/\//iu.test(value);
}

/**
 * Explicit OSC 8 targets may be `file://` URIs; everything else is a path relative to `cwd`.
 * Null for a file on another machine: after `ssh appdev` in a Mate's terminal, `ls --hyperlink`
 * names appdev's own paths, which the Mate would open from its own disk.
 */
export function resolveTerminalLinkTarget(
  text: string,
  cwd: string,
  serverHostname: string | undefined,
): string | null {
  const fileUrl = parseTerminalFileUrl(text);
  if (fileUrl === null) return resolvePathLinkTarget(text, cwd);
  const windows = isWindowsPathStyle(cwd);
  const local = fileUrl.host === "" || isServerHost(fileUrl.host, serverHostname);
  // Only Windows reaches another machine's files by name, as a UNC path.
  if (!local && !windows) return null;
  const path = windows
    ? local
      ? fileUrl.path.replace(/^\/(?=[A-Za-z]:)/, "") // The URL parser writes `C:/x` as `/C:/x`.
      : `\\\\${fileUrl.host}${fileUrl.path.replaceAll("/", "\\")}`
    : fileUrl.path;
  const position = fileUrl.hash.match(/^#L(\d+)(?:C(\d+))?$/iu);
  if (!position?.[1]) return path;
  return `${path}:${position[1]}${position[2] ? `:${position[2]}` : ""}`;
}

/** The host producers such as GNU `ls` put in the URI: the server's own name, short or full. */
function isServerHost(host: string, serverHostname: string | undefined): boolean {
  if (!serverHostname) return false;
  const name = host.toLowerCase();
  const server = serverHostname.toLowerCase();
  return name === server || name === server.split(".")[0] || name.split(".")[0] === server;
}

function parseTerminalFileUrl(text: string): { host: string; path: string; hash: string } | null {
  if (!/^file:\/\//iu.test(text)) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const path = safeDecodeURIComponent(url.pathname);
  if (path.length === 0) return null;
  const host = url.hostname.toLowerCase() === "localhost" ? "" : url.hostname;
  return { host, path, hash: url.hash };
}

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function collectWrappedTerminalLinkLine(
  bufferLineNumber: number,
  getLine: (bufferLineIndex: number) => TerminalBufferLineLike | null | undefined,
): WrappedTerminalLinkLine | null {
  const anchorLine = getLine(bufferLineNumber - 1);
  if (!anchorLine) return null;

  let startBufferLineNumber = bufferLineNumber;
  let startLine = anchorLine;

  while (startBufferLineNumber > 1 && startLine.isWrapped) {
    const previousLine = getLine(startBufferLineNumber - 2);
    if (!previousLine) return null;
    startBufferLineNumber -= 1;
    startLine = previousLine;
  }

  const segments: WrappedTerminalLinkLineSegment[] = [];
  let nextStartIndex = 0;
  let currentBufferLineNumber = startBufferLineNumber;

  while (true) {
    const currentLine = getLine(currentBufferLineNumber - 1);
    if (!currentLine) break;

    const nextLine = getLine(currentBufferLineNumber);
    const hasWrappedContinuation = nextLine?.isWrapped === true;
    const text = currentLine.translateToString(!hasWrappedContinuation);

    segments.push({
      bufferLineNumber: currentBufferLineNumber,
      text,
      startIndex: nextStartIndex,
      endIndex: nextStartIndex + text.length,
    });
    nextStartIndex += text.length;

    if (!hasWrappedContinuation) break;
    currentBufferLineNumber += 1;
  }

  return {
    text: segments.map((segment) => segment.text).join(""),
    segments,
  };
}

export function isTerminalLinkActivation(
  event: Pick<MouseEvent, "metaKey" | "ctrlKey">,
  platform = typeof navigator === "undefined" ? "" : navigator.platform,
): boolean {
  if (platform.length === 0) return false;
  return isMacPlatform(platform)
    ? event.metaKey && !event.ctrlKey
    : event.ctrlKey && !event.metaKey;
}

export function resolvePathLinkTarget(rawPath: string, cwd: string): string {
  const { path, line, column } = splitPathAndPosition(rawPath);

  let resolvedPath = path;
  if (path.startsWith("~/")) {
    const home = inferHomeFromCwd(cwd);
    if (home) {
      const separator: "/" | "\\" = isWindowsPathStyle(home) ? "\\" : "/";
      resolvedPath = joinPath(home, path.slice(2), separator);
    }
  } else if (!isAbsolutePath(path)) {
    const separator: "/" | "\\" = isWindowsPathStyle(cwd) ? "\\" : "/";
    resolvedPath = joinPath(cwd, path, separator);
  }
  resolvedPath = normalizeDotSegments(resolvedPath, isWindowsPathStyle(resolvedPath) ? "\\" : "/");

  if (!line) return resolvedPath;
  return `${resolvedPath}:${line}${column ? `:${column}` : ""}`;
}
