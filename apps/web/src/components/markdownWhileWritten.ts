/**
 * A message's markdown as it is drawn while it is still being written. Its last line may stop inside
 * a mark — a bold term, a line of code, a link's address — and drawn as it stands that mark shows as
 * the characters it is typed with until its end comes: a link's whole address took a line or two of
 * its own and gave them back, a few times in every reply. Here what is open is closed, a link still
 * coming is its words alone, and a mark with nothing behind it yet waits for what follows.
 *
 * Only the last line is read, and the table it may stand in: a mark an earlier line left open is the
 * writer's own. Inside a fence of code nothing is a mark. The whole message is drawn as it is.
 */
export function markdownWhileWritten(text: string): string {
  const start = text.lastIndexOf("\n") + 1;
  const before = text.slice(0, start);
  const line = text.slice(start);
  if (insideFence(text)) return /^\s*(?:`+|~+)$/.test(line) ? before : text;
  const table = tableStart(text);
  if (table !== null && !hasTableHead(text.slice(table))) return text.slice(0, table);
  // A line that is only its mark so far: an empty item, or a rule that makes the words over it a
  // heading. A number alone may be the whole answer, unless something stands over it.
  if (/^\s*(?:[-+*=_]+|#{1,6}|>|`{1,2}|[-+*]\s+\[[ xX]?\]?)\s*$/.test(line)) return before;
  if (before.trim() !== "" && /^\s*\d{1,9}[.)]?\s*$/.test(line)) return before;
  return before + closeMarks(line);
}

/** Whether `text` ends inside a fence of code. */
function insideFence(text: string): boolean {
  let fence: string | null = null;
  for (const [, mark = "", rest = ""] of text.matchAll(/^[ \t>]*(`{3,}|~{3,})([^\n]*)$/gm)) {
    if (fence === null) fence = mark;
    else if (mark[0] === fence[0] && mark.length >= fence.length && rest.trim() === "")
      fence = null;
  }
  return fence !== null;
}

/** Where the table `text` ends in starts; null when its last line is no row. */
function tableStart(text: string): number | null {
  let start: number | null = null;
  for (let end = text.endsWith("\n") ? text.length - 1 : text.length; end >= 0;) {
    const from = text.lastIndexOf("\n", end - 1) + 1;
    if (!/^\s*\|/.test(text.slice(from, end))) break;
    start = from;
    end = from - 1;
  }
  return start;
}

/** Whether a table's rows hold its head and the whole line under it, which make it one. */
function hasTableHead(rows: string): boolean {
  return /^[^\n]*\n\s*\|(?:\s*:?-+:?\s*\|)+\s*\n/.test(rows);
}

/** What may follow an opening mark: words, or what words are set in. */
const OPENS = /[\p{L}\p{N}"'“‘([`]/u;
const WORD = /[\p{L}\p{N}_]/u;

/** One line with what it leaves open closed, and what has nothing in it yet left out. */
function closeMarks(written: string): string {
  let line = written;
  const open: string[] = [];
  const closed = (inner = "") => line.trimEnd() + inner + open.toReversed().join("");
  for (let at = 0; at < line.length;) {
    const char = line[at]!;
    if (char === "\\") {
      if (at === line.length - 1) line = line.slice(0, at);
      at += 2;
    } else if (char === "`") {
      const mark = /^`+/.exec(line.slice(at))![0];
      const code = line.slice(at + mark.length);
      const end = new RegExp(`(?<!\`)${mark}(?!\`)`).exec(code);
      if (end !== null) {
        at += mark.length + end.index + mark.length;
        continue;
      }
      if (mark.length > 1) line = line.replace(/`+$/, "");
      const inner = line.slice(at + mark.length).trim();
      if (inner !== "") return closed(inner.endsWith("`") ? ` ${mark}` : mark);
      line = line.slice(0, at);
    } else if (
      (char === "[" && !WORD.test(line[at - 1] ?? " ") && !/\d/.test(line[at + 1] ?? " ")) ||
      (char === "!" && line[at + 1] === "[")
    ) {
      const label = at + (char === "!" ? 2 : 1);
      const labelEnd = closerOf(line, label, "[", "]");
      const address = labelEnd !== null && line[labelEnd + 1] === "(" ? labelEnd + 2 : null;
      const addressEnd = address === null ? null : closerOf(line, address, "(", ")");
      if (addressEnd !== null) {
        at = addressEnd + 1;
      } else if (labelEnd !== null && address === null && labelEnd + 1 < line.length) {
        // Brackets with no address behind them are the writer's own.
        at = label;
      } else if (char === "!") {
        line = line.slice(0, at);
      } else {
        line = line.slice(0, at) + line.slice(label, labelEnd ?? undefined);
      }
    } else if (startsLate(line, at)) {
      line = line.slice(0, at);
    } else if (char === "*" || char === "_" || char === "~") {
      const mark = line.slice(at).match(char === "*" ? /^\*+/ : char === "_" ? /^_+/ : /^~+/)![0];
      const prev = line[at - 1] ?? " ";
      const next = line[at + mark.length];
      const last = open.lastIndexOf(mark);
      if (last !== -1 && !/\s/.test(prev) && (next === undefined || !WORD.test(next))) {
        open.length = last;
      } else if (next === undefined) {
        // An opening mark with nothing behind it yet, or half of a closing one.
        line = line.slice(0, at);
      } else if (!WORD.test(prev) && OPENS.test(next) && (char !== "~" || mark.length === 2)) {
        open.push(mark);
      }
      at += mark.length;
    } else {
      at += 1;
    }
  }
  return open.length === 0 ? line : closed();
}

/** Whether `line` ends in what may yet start a picture or a tag: "!", "<", "<kb", "</kbd". */
function startsLate(line: string, at: number): boolean {
  const rest = line.slice(at);
  const apart = !WORD.test(line[at - 1] ?? " ");
  return (
    rest === "<" ||
    (rest === "!" && /^\s*$/.test(line[at - 1] ?? " ")) ||
    (apart ? /^<[a-z!/][^\s>]*$/i : /^<\/[^\s>]*$/).test(rest)
  );
}

/** Where what opened before `from` closes on this line, pairs inside it counted; null: not yet. */
function closerOf(line: string, from: number, opens: string, closes: string): number | null {
  let depth = 0;
  for (let at = from; at < line.length; at += 1) {
    if (line[at] === "\\") at += 1;
    else if (line[at] === opens) depth += 1;
    else if (line[at] === closes) {
      if (depth === 0) return at;
      depth -= 1;
    }
  }
  return null;
}
