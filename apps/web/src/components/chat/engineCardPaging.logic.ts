/**
 * An engine Mate's run not held whole when its card paints (`engineCardPaging`): its worked line
 * counts its effort from the server's summary of its runs, and its scroll draws the stretch of
 * lines held whole, the rest paging in as the person opens it and scrolls to them.
 */
import type { RunRecord } from "@t3tools/contracts";
import {
  engineCardCounts,
  type EngineCardCounts,
  type EngineCardPaging,
} from "@t3tools/client-runtime/data";

import {
  ACTIVITY_ORDER,
  ZEROPS_TOOL_KIND,
  type ActivityKind,
  type OutcomeActivity,
  type OutcomeModel,
} from "./conversation.logic";
import { classifyZeropsCall } from "@t3tools/client-runtime/zerops/model";

/** A call's step as the worked line counts it; a generic or MCP call by its tool. */
const STEP_KIND: Readonly<Record<string, ActivityKind>> = {
  command: "command",
  read: "read",
  look: "look",
  search: "code-search",
  web: "search",
  helper: "helpers",
};

/** A generic call whose tool says what it did: a fetch reads a page, a web search searches. */
const NAMED_TOOL_KIND: Readonly<Record<string, ActivityKind>> = {
  WebFetch: "fetch",
  WebSearch: "search",
};

/**
 * What a tool's calls count as: a Zerops tool by what it did ("the Zerops guides read"), every other
 * as a tool used — one whose result is a row of its card (a deploy, a check) too: every call the
 * Mate made counts (Milo's third stress run read "1 tool used" for six Zerops calls).
 */
function toolKind(name: string): ActivityKind | null {
  const named = NAMED_TOOL_KIND[name];
  if (named !== undefined) return named;
  const bare = name.split("__").at(-1) ?? name;
  // A tool the timeline never draws (the question asked, a tool search) is no effort to count.
  if (classifyZeropsCall(bare, undefined, "completed") === "hidden") return null;
  return ZEROPS_TOOL_KIND[bare] ?? "tool";
}

/** What a card's calls came to, by kind, from its runs' summaries: its worked line's effort. */
export function effortOfCounts(counts: EngineCardCounts): OutcomeActivity[] {
  const by = new Map<ActivityKind, number>();
  const add = (kind: ActivityKind, count: number) => {
    if (count > 0) by.set(kind, (by.get(kind) ?? 0) + count);
  };
  let generic = 0;
  for (const [step, count] of Object.entries(counts.calls)) {
    if (step === "edit") continue;
    const kind = STEP_KIND[step];
    if (kind === undefined) generic += count;
    else add(kind, count);
  }
  add("edit", counts.edited ?? counts.calls.edit ?? 0);
  for (const [name, count] of Object.entries(counts.tools)) {
    generic -= count;
    const kind = toolKind(name);
    if (kind !== null) add(kind, count);
  }
  // Calls the summary named no tool for (its budget kept only the most).
  add("tool", generic);
  return ACTIVITY_ORDER.flatMap((kind) => {
    const count = by.get(kind);
    return count === undefined ? [] : [{ kind, count }];
  });
}

/** A settled card's outcome with its effort counted from its summary, when it pages. */
export function withPagedEffort(
  outcome: OutcomeModel | null,
  paging: EngineCardPaging | null,
): OutcomeModel | null {
  if (outcome === null || paging === null) return outcome;
  return { ...outcome, activity: effortOfCounts(paging.counts) };
}

/**
 * An engine card's effort: what its runs' summaries count, the same whether its items stream in
 * live or a reload holds only some of them (Milo's stress run read "6 commands · 1 web search ·
 * 1 tool used" live and "7 commands · 2 tools used" after a reload).
 */
export function engineCardEffort(runs: ReadonlyArray<RunRecord>): OutcomeActivity[] {
  return effortOfCounts(engineCardCounts(runs));
}

/** The lines a paging card's scroll draws: those within the stretch held whole. */
export function heldLines<Line extends { readonly at: string }>(
  lines: ReadonlyArray<Line>,
  paging: EngineCardPaging | null,
): ReadonlyArray<Line> {
  if (paging === null || (paging.since === null && paging.through === null)) return lines;
  if (!paging.holdsLines) return [];
  const since = paging.since === null ? Number.NEGATIVE_INFINITY : Date.parse(paging.since);
  const through = paging.through === null ? Number.POSITIVE_INFINITY : Date.parse(paging.through);
  return lines.filter((line) => {
    const at = Date.parse(line.at);
    return at >= since && at <= through;
  });
}

/** Which way a paging card's scroll has lines still to read, and whether a page is on its way. */
export interface ScrollPages {
  readonly earlier: boolean;
  readonly later: boolean;
  readonly reading: boolean;
  readonly read: (direction: "earlier" | "later") => void;
}

/** How near its end the scroll reads the next page: before the person reaches it. */
const PAGE_REACH_PX = 480;

/**
 * Which page a scroll standing at `scroll` reads next: the later one as its foot nears, the earlier
 * one as its top nears with every held line drawn (`from` 0); none while one is on its way.
 */
export function pageReached(
  scroll: {
    readonly scrollTop: number;
    readonly scrollHeight: number;
    readonly clientHeight: number;
  },
  from: number,
  pages: Pick<ScrollPages, "earlier" | "later" | "reading">,
): "earlier" | "later" | null {
  if (pages.reading) return null;
  if (pages.later && scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < PAGE_REACH_PX)
    return "later";
  if (pages.earlier && from === 0 && scroll.scrollTop < PAGE_REACH_PX) return "earlier";
  return null;
}

/**
 * Which page a card reads next to hold a line at `at` (a message a closed card's line opens the
 * work at, R5): earlier while it stands before the first line held, later while after the last;
 * none once held, or for a card read whole.
 */
export function pageToward(
  paging: { readonly since: string | null; readonly through: string | null } | null,
  at: string,
): "earlier" | "later" | null {
  if (paging === null) return null;
  const when = Date.parse(at);
  if (paging.since !== null && when < Date.parse(paging.since)) return "earlier";
  if (paging.through !== null && when > Date.parse(paging.through)) return "later";
  return null;
}
