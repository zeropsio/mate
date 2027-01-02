/**
 * What a Mate asks of its person, as the question a row says (`ConversationRow`'s waiting words) and
 * a card's own title where the two are the same: always what is asked, never the reason it is asked
 * for, which stands on the card.
 */
import type { RequestAsk } from "@t3tools/contracts";

import { countWords } from "./listWords.ts";

/** The longest a command, a path or a list stands in a row's question, so its end still reads. */
const NAMED_MAX = 200;

/** The repository's address as people write it: `github.com/owner/repo`. */
export function originAddress(url: string): string {
  return url.replace(/^https:\/\//iu, "").replace(/\.git\/?$/u, "");
}

const ON_GITHUB = /^https?:\/\/github\.com\//iu;

/** Where the code of a repository is kept, asked; one outside GitHub is only kept in Mate. */
export function originAskQuestion(url: string, ref?: string): string {
  const branch = ref === undefined ? "" : `, branch ${ref}`;
  const code = `${originAddress(url)}${branch}`;
  return ON_GITHUB.test(url)
    ? `Where do you keep the code of ${code}?`
    : `Keep the code of ${code} in Mate?`;
}

/** Words on one line, cut to `max`. */
const short = (words: string, max = NAMED_MAX): string => {
  const line = words.replace(/\s+/gu, " ").trim();
  return line.length <= max ? line : `${line.slice(0, max - 1).trimEnd()}…`;
};

/** The longest question a row says whole: its three lines on a card. */
const ROW_MAX = 120;

/**
 * A question as a row says it: one told at length ends with what it asks, and a row's cut would keep
 * only what leads up to it. The whole stands where it is answered.
 */
function questionAsked(words: string): string {
  const line = words.replace(/\s+/gu, " ").trim();
  if (line.length <= ROW_MAX) return line;
  const last = line.split(/(?<=[.!?]) (?=\p{Lu})/u).at(-1) ?? line;
  return last.endsWith("?") ? last : line;
}

/** A tool's request as a driver sums it up: the tool, then what it is given ("Bash: ls"). */
const TOOL_DETAIL = /^([\w.-]+): ([\s\S]*)$/u;

/** The path a file tool's request names, among what it is given. */
const pathOf = (detail: string): string | null => {
  const given = TOOL_DETAIL.exec(detail)?.[2] ?? detail;
  if (!given.trimStart().startsWith("{")) return given.trim() === "" ? null : given;
  return /"(?:file_path|path|notebook_path)":"([^"]+)"/u.exec(given)?.[1] ?? null;
};

/** What an approval asks to do. Its whole detail stands where it is decided. */
function approvalQuestion(requestKind: string, detail: string): string {
  switch (requestKind) {
    case "command":
    case "command_execution_approval":
    case "exec_command_approval": {
      const command = short(TOOL_DETAIL.exec(detail)?.[2] ?? detail);
      return command === "" ? "May I run a command?" : `May I run “${command}”?`;
    }
    case "file-read":
    case "file_read_approval": {
      const path = pathOf(detail);
      return path === null ? "May I read your files?" : `May I read ${short(path)}?`;
    }
    case "file-change":
    case "file_change_approval":
    case "apply_patch_approval": {
      const path = pathOf(detail);
      return path === null ? "May I change files?" : `May I change ${short(path)}?`;
    }
    // Another service's own question, in its words.
    case "mcp-elicitation":
    case "mcp_elicitation_approval":
      return detail.trim() === "" ? "May I use a tool?" : detail;
    case "dynamic_tool_call": {
      const tool = TOOL_DETAIL.exec(detail)?.[1];
      return tool === undefined ? "May I use a tool?" : `May I use ${tool}?`;
    }
    default:
      return detail.trim() === ""
        ? "May I have a permission?"
        : `May I have this permission: ${short(detail)}?`;
  }
}

/** A value inside the question: a label starting with "Your" or "The" goes on, no new sentence. */
function named(ask: { readonly key: string; readonly label?: string | undefined }): string {
  return (ask.label ?? ask.key).replace(/^(?:Your|The|An?) /u, (word) => word.toLowerCase());
}

/**
 * What a request asks, as a question; none for one whose row has words of its own (where to start,
 * a plan) and for a kind this build does not know.
 */
export function askQuestion(ask: RequestAsk): string | null {
  switch (ask.kind) {
    case "approval":
      return approvalQuestion(ask.requestKind, ask.detail);
    case "question": {
      const first = ask.questions[0] as { readonly question?: unknown } | undefined;
      return typeof first?.question === "string" ? questionAsked(first.question) : null;
    }
    case "vault":
      return `Can you add ${named(ask)} to the vault?`;
    case "secret":
      return `Can you add ${named(ask)} to ${ask.environment.name}?`;
    case "origin":
      return originAskQuestion(ask.url, ask.ref);
    case "mirror":
      return `Can you connect ${ask.repo} to GitHub?`;
    case "github-send":
      return `Can you send #${String(ask.change)} to GitHub?`;
    case "board":
      return `Put “${short(ask.title)}” on the Board?`;
    case "board-plan":
      return `Put ${countWords(ask.tasks.length, "task")} on the Board?`;
    default:
      return null;
  }
}
