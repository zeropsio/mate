import type { MateLimit } from "@t3tools/client-runtime/data";
import { type ConversationTurn, isResumePrompt } from "../conversation.logic";
import type { TimelineRowsInput } from "./input";
import type { MessagesTimelineRow } from "./row";
import { withParts } from "./stable.logic";

/**
 * The one live usage-limit pause: the newest notice not picked up again, unless a card waiting on
 * the limit stands after it (a later run that worked holds the live pause itself).
 */
export function livePauseId(listRows: ReadonlyArray<MessagesTimelineRow>): string | null {
  const rows = withParts(listRows);
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const row = rows[index]!;
    if (row.kind === "record" && row.status?.paused !== undefined) return null;
    if (row.kind === "pause") return row.resumedAt === null ? row.id : null;
  }
  return null;
}

/**
 * The live usage-limit pause that fills the conversation as its stage: the server's own pause,
 * while the limit holds, with nothing after it. Otherwise the pause is a notice card where the run
 * ended, and what follows it (a message held for the reset) sits right under it.
 */
export function livePauseStageId(
  rows: ReadonlyArray<MessagesTimelineRow>,
  limit: MateLimit,
  serverPause: { readonly resetsAt: string } | null,
): string | null {
  if (limit.kind !== "limited" || serverPause === null) return null;
  // A notice at the end (S6) is the person's to read, not something that followed the pause.
  const last = withParts(rows).findLast((row) => row.kind !== "notice");
  return last?.kind === "pause" && last.resumedAt === null ? last.id : null;
}

type PauseRow = Extract<MessagesTimelineRow, { kind: "pause" }>;

/** The conversation's usage-limit pauses, and what the turns they hold draw of them. */
export interface TurnPauses {
  readonly byTurnKey: ReadonlyMap<string, PauseRow>;
  /** The turns a pause folded: they draw nothing of their own. */
  readonly foldedTurnKeys: ReadonlySet<string>;
  readonly latest: PauseRow | undefined;
  readonly resumesToldByPause: ReadonlySet<string>;
  readonly refusedOnly: (turn: ConversationTurn) => boolean;
}

export function pausesOf(
  turns: ReadonlyArray<ConversationTurn>,
  input: Pick<TimelineRowsInput, "runCards" | "cardPaging">,
): TurnPauses {
  const pauseByTurnKey = new Map<string, PauseRow>();
  const foldedTurnKeys = new Set<string>();
  let openPause: PauseRow | null = null;
  const pauseRows: Array<PauseRow> = [];
  // The limit refused the turn before it did anything: a page that holds only its words is no
  // proof, its card's summary is (a reload holds the person's message and the run's last words).
  const refusedOnlyOf = (turn: ConversationTurn) =>
    turn.limitOnly && !(input.cardPaging?.[turn.turnId ?? ""]?.hasWork ?? false);
  // The server's resume messages a pause already tells as picked up: the pause says it, once.
  const resumesToldByPause = new Set<string>();
  // Picked up when it ran again: a held message was sent long before.
  const resumeOpenPause = (turn: ConversationTurn) => {
    if (openPause === null) return;
    const opener = turn.span.opener;
    if (opener !== null && isResumePrompt(opener.message.text)) resumesToldByPause.add(opener.id);
    const index = pauseRows.indexOf(openPause);
    const resumed = {
      ...openPause,
      resumedAt: turn.ranFrom ?? turn.stretches[0]?.startedAt ?? null,
    };
    pauseRows[index] = resumed;
    for (const [key, value] of pauseByTurnKey)
      if (value === openPause) pauseByTurnKey.set(key, resumed);
    openPause = null;
  };
  // The card the limit held went on by itself, its own runs after the limit (a resume, a probe,
  // or the person's Continue on another agent): picked up when that run started, on the agent it
  // ran on, never only once a later turn runs.
  const settleWithinCard = (turn: (typeof turns)[number]) => {
    if (openPause === null) return;
    const card = input.runCards[turn.turnId ?? ""];
    const wait = card?.limitWaits.at(-1);
    if (card === undefined || wait === undefined || card.runs.at(-1)?.end?.kind === "usage-limit")
      return;
    const index = pauseRows.indexOf(openPause);
    const resumed = {
      ...openPause,
      resumedAt: new Date(wait.to).toISOString(),
      ...(wait.on === undefined ? {} : { resumedOn: wait.on }),
    };
    pauseRows[index] = resumed;
    for (const [key, value] of pauseByTurnKey)
      if (value === openPause) pauseByTurnKey.set(key, resumed);
    openPause = null;
  };
  for (const turn of turns) {
    if (turn.limit === null) {
      const didWork = turn.stretches.some((stretch) => stretch.entries.length > 0) || turn.live;
      if (didWork) resumeOpenPause(turn);
      continue;
    }
    // A run that worked before the limit cut it ends the pause before it: one live pause, the
    // newest (review of B5, 2026-10-12).
    if (!refusedOnlyOf(turn)) resumeOpenPause(turn);
    if (openPause && turn.limitOnly) {
      const index = pauseRows.indexOf(openPause);
      const grown: PauseRow = {
        ...openPause,
        held: openPause.held + 1,
        resetsAt: turn.limit.resetsAt ?? openPause.resetsAt,
      };
      pauseRows[index] = grown;
      for (const [key, value] of pauseByTurnKey)
        if (value === openPause) pauseByTurnKey.set(key, grown);
      openPause = grown;
      if (turn.span.opener === null) foldedTurnKeys.add(turn.key);
      settleWithinCard(turn);
      continue;
    }
    const provider = turn.limit.provider;
    const answerAt = turn.limit.createdAt;
    const row: PauseRow = {
      kind: "pause",
      id: `pause:${turn.key}`,
      ...(provider === null ? {} : { provider }),
      ...(turn.limit.window === undefined ? {} : { window: turn.limit.window }),
      createdAt: answerAt,
      resetsAt: turn.limit.resetsAt,
      resumedAt: null,
      held: 0,
      ...(refusedOnlyOf(turn) ? { beforeStart: true as const } : {}),
    };
    pauseRows.push(row);
    pauseByTurnKey.set(turn.key, row);
    openPause = row;
    settleWithinCard(turn);
  }

  return {
    byTurnKey: pauseByTurnKey,
    foldedTurnKeys,
    latest: pauseRows.at(-1),
    resumesToldByPause,
    refusedOnly: refusedOnlyOf,
  };
}
