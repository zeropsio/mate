import type { EngineRunCard } from "@t3tools/client-runtime/data";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import type { NoticeKey } from "@t3tools/client-runtime/data/projections/work";
import { newestPages } from "@t3tools/client-runtime/zerops/publishedPage";
import {
  type RunRecord,
  mateMessageSenderName,
  sameRunDraft,
  SIGNED_IN_WAKE,
} from "@t3tools/contracts";
import { quotedRequest } from "@t3tools/shared/composerPictures";
import type { TrackedCommands } from "~/zerops/runSteps/steps";
import { isQuestionToolCall } from "~/zerops/runSteps/toolCalls";
import type { TimelineEntry } from "../../../session-logic";
import {
  type ConversationTurn,
  type OutcomeActivity,
  type ConversationStructure,
  conversationWorkPlacement,
  isLandedNotice,
  readSlashCommand,
  turnsAfter,
  deriveOutcome,
  outcomeDraws,
  stretchFace,
  type Stretch,
  standingIncidents,
  crewCardOf,
} from "../conversation.logic";
import { engineCardEffort } from "../engineCardPaging.logic";
import type { EngineStart } from "../liveCalls.logic";
import { workedMs, chatItemHasLine, failureStanding, runSilence } from "../runCard.logic";
import { turnAsks } from "./asks.logic";
import { piecePlacement } from "./attached.logic";
import {
  wokenBy,
  type BackgroundOpener,
  backgroundRunSummary,
  helperFinishedSummary,
  backgroundWoke,
  jobsRow,
} from "./backgroundRows.logic";
import { remembered } from "./cache";
import type { TimelineRowsInput } from "./input";
import type { TurnPauses } from "./pauses.logic";
import { type TaskBriefs, personRowsOf, sentInto } from "./personRows.logic";
import {
  type BatchReading,
  batchReads,
  stretchBatch,
  recordReads,
  stretchRecord,
  liveActivity,
  assembleRecordCard,
} from "./record.logic";
import { draftsSettledBy, changeRefusalRow } from "./refusals.logic";
import type { MessagesTimelineRow, RecordItem, RunWoke, RunStatus, FoldsFrom } from "./row";
import type { SeamWriter } from "./seams.logic";
import { NO_DREW } from "./stable.logic";

/** What an engine card's last run does before it started, or null once it has. */
function engineStartOf(card: EngineRunCard | undefined): EngineStart | null {
  const run = card?.runs.at(-1);
  if (run === undefined || run.startedAt !== null) return null;
  return run.state === "admitted" ? "admission" : run.state === "sending" ? "session" : null;
}

/**
 * The pages a turn's calls published, each the newest under its title (`newestPages`): a call's
 * record carries its page by reference (`zerops_publish_page`), on the engine only.
 */
function turnPages(turn: ConversationTurn): Array<Extract<MessagesTimelineRow, { kind: "page" }>> {
  const pages: Array<Extract<MessagesTimelineRow, { kind: "page" }>> = [];
  for (const stretch of turn.stretches)
    for (const candidate of stretch.entries) {
      if (candidate.kind !== "generic-call" && candidate.kind !== "work") continue;
      const page = candidate.entry.publishedPage;
      if (page === undefined) continue;
      pages.push({
        kind: "page",
        id: `page:${candidate.entry.toolCallId ?? candidate.id}`,
        createdAt: new Date(page.publishedAt).toISOString(),
        page,
        itemId: candidate.entry.toolCallId ?? null,
      });
    }
  return newestPages(pages, (row) => row.page.title);
}

/**
 * How long a run waited, which is not the Mate's work: on the person, from
 * each question or approval it asked to their answer, and on its helpers,
 * from a turn's end to the turn their results woke (review of pass 42: a
 * 20-minute helper between two short turns read "worked 21m"). Live, a wait
 * still open is where the clock stands still; settled, a person's wait
 * lasted to the run's end.
 */
function waitedOn(turn: ConversationTurn): {
  waitedMs: number;
  /** Of it, what it waited on the person alone: their answers and approvals. */
  personMs: number;
  waitingSince: string | null;
} {
  let waitedMs = 0;
  let personMs = 0;
  let since: TimelineEntry | null = null;
  for (const [position, stretch] of turn.stretches.entries()) {
    const before = position === 0 ? null : (turn.stretches[position - 1]?.endedAt ?? null);
    if (stretch.lead === null && before !== null) {
      waitedMs += Math.max(0, Date.parse(stretch.startedAt) - Date.parse(before)) || 0;
    }
    for (const entry of stretch.entries) {
      if (entry.kind !== "work") continue;
      const kind = entry.entry.sourceActivityKind;
      if (kind === "user-input.requested" || kind === "approval.requested") since ??= entry;
      else if ((kind === "user-input.resolved" || kind === "approval.resolved") && since !== null) {
        personMs += Math.max(0, Date.parse(entry.createdAt) - Date.parse(since.createdAt)) || 0;
        since = null;
      }
    }
  }
  waitedMs += personMs;
  if (since === null) {
    return { waitedMs, personMs, waitingSince: null };
  }
  if (turn.live) return { waitedMs, personMs, waitingSince: since.createdAt };
  const end = turn.stretches.at(-1)?.endedAt ?? null;
  const left = Math.max(0, end === null ? 0 : Date.parse(end) - Date.parse(since.createdAt)) || 0;
  return { waitedMs: waitedMs + left, personMs: personMs + left, waitingSince: null };
}

/**
 * Where a run's span begins: its admission, the moment it left its queue, so the session opening
 * is its work and the clock counts through it at one step a second (its count from the start held
 * 0:03 for 3.96 s, 2026-11-20); the queue before it is not work (Theo, 2026-11-13).
 */
function runSpanStart(run: RunRecord): number | null {
  return run.admittedAt ?? run.startedAt;
}

/**
 * An engine card's runs as the engine recorded them: the time the runs over ran, each from its
 * admission to its end, and when the one on, if any, was admitted. Over, less what it waited on the
 * person, it is the card's worked time; the wait on its jobs between the runs is not work (V1
 * already leaves a wait on helpers out, review of pass 42).
 */
function engineRanSoFar(runs: ReadonlyArray<RunRecord>): {
  readonly ms: number;
  readonly since: number | null;
} {
  let ms = 0;
  let since: number | null = null;
  for (const run of runs) {
    const start = runSpanStart(run);
    if (start === null) continue;
    if (run.endedAt === null) since = start;
    else ms += Math.max(0, run.endedAt - start);
  }
  return { ms, since };
}

/** The effort of a turn no record names yet. */
const NO_EFFORT: OutcomeActivity[] = [];

/** A card none of whose runs started: ended before it began (R8, a notice withdrawn while queued). */
export const ranNone = (runs: ReadonlyArray<{ readonly startedAt: unknown }>): boolean =>
  runs.length > 0 && runs.every((run) => run.startedAt === null);

/** Draws each turn: its opener, its card, its answer, and what it left for the person. */
export function turnWriter({
  input,
  entries,
  structure,
  rows,
  cardRanges,
  seams,
  briefs,
  pauses,
  personRow,
  reading,
  tracked,
  drafts,
}: {
  readonly input: TimelineRowsInput;
  readonly entries: ReadonlyArray<TimelineEntry>;
  readonly structure: ConversationStructure;
  /** The conversation's rows, in the order they are drawn: the turn's go to its end. */
  readonly rows: MessagesTimelineRow[];
  /** Each card's rows, its line first: the turn's card is added. */
  readonly cardRanges: Array<readonly [start: number, end: number]>;
  readonly seams: SeamWriter;
  readonly briefs: TaskBriefs;
  readonly pauses: TurnPauses;
  readonly personRow: ReturnType<typeof personRowsOf>;
  readonly reading: BatchReading;
  readonly tracked: TrackedCommands;
  readonly drafts: ReturnType<typeof draftsSettledBy>;
}): (turn: ConversationTurn) => void {
  const { cache } = input;
  const turnByKey = new Map(structure.turns.map((turn) => [turn.key, turn]));
  // Which agent wrote a turn, named on its line where it ran on another agent than the turn
  // before it (`EngineRunCard.agent`).
  const agentByTurnKey = new Map(
    structure.turns.flatMap((turn) => {
      const name = input.runCards[turn.turnId ?? ""]?.agent;
      return name === undefined ? [] : [[turn.key, name] as const];
    }),
  );
  // Which turn each change's card, and the work no Draft holds yet, stands under.
  const piecesByTurn = piecePlacement(
    structure.turns,
    input.builderPieces ?? [],
    input.handedPieces ?? [],
  );
  const handedIds = new Set((input.handedPieces ?? []).map(({ id }) => id));
  const placement = conversationWorkPlacement(
    structure.turns,
    (turn) => {
      const card = input.runCards[turn.turnId ?? ""];
      const effort = card === undefined ? NO_EFFORT : engineCardEffort(card.runs);
      return effort.some(({ kind }) => kind === "edit");
    },
    (turn) => input.runCards[turn.turnId ?? ""],
    input.appId,
  );
  const stoodBy = structure.turns.filter((turn) =>
    turn.stretches.some(({ entries }) =>
      entries.some((entry) => entry.kind === "operation" && entry.operation.stood !== undefined),
    ),
  );
  const landedByTurnKey = new Map<
    string,
    Array<Extract<TimelineEntry, { kind: "change-notice" }>>
  >();
  for (const [index, entry] of entries.entries()) {
    if (!isLandedNotice(entry)) continue;
    const stretch = structure.stretchByIndex.get(index);
    if (!stretch) continue;
    const list = landedByTurnKey.get(stretch.turnKey);
    if (list) list.push(entry);
    else landedByTurnKey.set(stretch.turnKey, [entry]);
  }

  const wokeBy = wokenBy(input, entries, structure);
  const turnIndex = new Map(structure.turns.map((turn, index) => [turn, index] as const));
  /**
   * One run of the Mate as the conversation draws it — a turn, from the
   * person's message that started it to its answer — as one card, however
   * often the person wrote while it worked. A message sent into the run is
   * delivered at the Mate's next step and the run goes on: it stands inside
   * the card where it arrived, under the Mate's words just before it, and
   * the line keeps saying the Mate is working until the run ends (the owner,
   * 2026-09-26: a message queued mid-run split the work into "Juno worked
   * for 1m 4s" and a reply, as if the Mate had finished — "it needs to be
   * handled properly").
   */
  // Turns brought over from the Mate's first version stand under one line that says so.
  const importedTurn = (turn: ConversationTurn) =>
    turn.turnId !== null && input.runCards[turn.turnId]?.runs[0]?.trigger.kind === "imported";
  let afterImported = false;
  const emitTurn = (turn: ConversationTurn) => {
    const imported = importedTurn(turn);
    if (imported && !afterImported) {
      rows.push({
        kind: "seam",
        id: `seam:imported:${turn.key}`,
        createdAt: turn.stretches[0]?.startedAt ?? "",
        seam: "imported",
        words: "Earlier, from Mate V1",
      });
    }
    afterImported = imported;
    emitTurnRows(turn);
    for (const piece of piecesByTurn.get(turn.key) ?? []) {
      rows.push({
        kind: "builder-piece",
        id: `builder-piece:${piece.id}`,
        createdAt: piece.createdAt,
        taskId: piece.id,
        ...(handedIds.has(piece.id) ? { handed: true as const } : {}),
      });
    }
    if (input.draftlessWork === true && turn.key === placement.draftless) {
      // A turn nobody wrote to (its background work woke it, a usage limit's resume) goes on with
      // the latest request's work: that request names it.
      const at = turnIndex.get(turn) ?? -1;
      const lead = structure.turns
        .slice(0, at + 1)
        .findLast((candidate) => candidate.stretches[0]?.lead != null)?.stretches[0]?.lead;
      const request = quotedRequest(lead?.message.text ?? "", lead?.message.attachments ?? []);
      rows.push({
        kind: "draftless-work",
        id: `draftless-work:${turn.key}`,
        createdAt: turn.stretches.at(-1)?.endedAt ?? turn.stretches[0]?.startedAt ?? "",
        request,
        running: turn.live,
      });
    }
  };
  // Each turn's worked time as it is drawn: a work's card says what all the turns it took worked.
  const worked = new Map<string, number>();
  const indexOf = (turnKey: string): number | undefined => {
    const turn = turnByKey.get(turnKey);
    return turn === undefined ? undefined : turnIndex.get(turn);
  };
  const cardWorkedMs = (turnKey: string): number => {
    const from = indexOf(placement.since.get(turnKey) ?? turnKey) ?? 0;
    const to = indexOf(turnKey) ?? from;
    let total = 0;
    for (let index = from; index <= to; index += 1)
      total += worked.get(structure.turns[index]!.key) ?? 0;
    return total;
  };
  const emitTurnRows = (turn: ConversationTurn) => {
    if (pauses.foldedTurnKeys.has(turn.key)) return;
    const first = turn.stretches[0];
    const last = turn.stretches.at(-1);
    if (first === undefined || last === undefined) return;

    const lead = first.lead !== null && first.leadIndex !== null ? first.lead : null;
    let noticeLead: {
      readonly row: MessagesTimelineRow;
      readonly about: NoticeKey["about"];
    } | null = null;
    if (lead !== null) {
      // Keyed by the message, as a loose message's seam is: the seam must not
      // change its identity when a turn claims the message it stands before.
      seams.before(lead.createdAt, lead.id);
      const person = personRow(lead, first.leadIndex!, first.aside);
      // HQ's notice that woke the run is quoted inside its card once the card is drawn.
      if (person?.kind === "mate-message" && person.item.kind === "notice")
        noticeLead = { row: person, about: person.item.about };
      else if (person !== null) rows.push(person);
      // A /compact is its own event line: it says when the context is
      // condensed, so its run draws no card and no second compaction line.
      // What the person sent while it ran is theirs all the same: it stands
      // after the line, and the run it started is drawn as any other.
      if (readSlashCommand(lead.message.text)?.name === "compact") {
        seams.ended(first.endedAt ?? first.startedAt);
        const [, next, ...rest] = turn.stretches;
        if (next !== undefined)
          emitTurn({ ...turn, stretches: [{ ...next, aside: false }, ...rest] });
        return;
      }
    }

    // The brief an expired sign-in refused, started again by the new one: nobody wrote it a second time.
    const signedIn = input.runCards[turn.turnId ?? ""]?.runs.find(
      ({ trigger, startedAt }) =>
        startedAt !== null && trigger.kind === "wake" && trigger.cause === SIGNED_IN_WAKE,
    );
    if (signedIn?.startedAt != null)
      rows.push({
        kind: "event",
        id: `signed-in:${signedIn.id}`,
        createdAt: new Date(signedIn.startedAt).toISOString(),
        event: { type: "resumed", after: "sign-in" },
      });

    // An answer that is the limit's own notice is the pause's to tell; one with no words draws
    // nothing (Milo's run 4: the limit's end carried its answer empty for 154 ms).
    const answer =
      turn.answerIsRefusal ||
      (turn.answer !== null &&
        !turn.answer.message.streaming &&
        turn.answer.message.text.trim().length === 0 &&
        (turn.answer.message.attachments?.length ?? 0) === 0)
        ? null
        : turn.answer;
    const pause = pauses.byTurnKey.get(turn.key) ?? null;
    // A card the limit held that went on by its own runs (`settleWithinCard`) is no pause here: it
    // ran, its head says on what, and its pause, picked up, stands before it.
    const { wentOn } = turn;
    const pausedHere = !wentOn && (pause !== null || turn.limitOnly);

    // A message still queued behind the run stands after its card (and after what the run left
    // for the person), in the order it was sent: the card belongs to the message that started it,
    // and a queued one starts a card of its own under itself once its run takes it (the owner,
    // 2026-12-18: "ta další zpráva se teda zařadí pod to a je možný, že si rozběhne taky další
    // fold"). A message the run took stands in its card, where the Mate read it.
    // What woke a run nobody wrote to start, as its record names it (`wokeBy`).
    const { woke, helper, merged } =
      lead === null ? wokeBy(turn) : { woke: [], helper: null, merged: null };
    /** What woke a run nobody wrote to, and whether its card quotes it. */
    let wokeFacts: BackgroundOpener | null = null;
    let quoted = false;
    const wokeIds = new Set(woke.map((entry) => entry.id));
    const exchanges: MessagesTimelineRow[] = [];
    // What the card holds besides its record: a plan to approve, a pause.
    const extras: MessagesTimelineRow[] = [];
    const items: RecordItem[] = [];
    // The batch rule reads the whole run: a call left open before the person
    // wrote into it goes stale too.
    const runEntries = turn.stretches.flatMap((part) => part.entries);
    const batch = remembered(
      cache?.batches,
      cache?.generation ?? 0,
      turn.key,
      () => batchReads(runEntries, reading),
      () => stretchBatch({ entries: runEntries }, reading),
    );
    turn.stretches.forEach((stretch, index) => {
      const person =
        index > 0 && stretch.lead !== null && stretch.leadIndex !== null
          ? personRow(stretch.lead, stretch.leadIndex, stretch.aside)
          : null;
      if (person !== null && stretch.lead !== null) {
        // A message sent into the run stands in its card, where the agent got it; one still queued
        // behind the run stands after the card.
        const into = stretch.lead.message.queued !== true;
        if (!into) exchanges.push(person);
        // Its delivery in words, from the engine's record of when the agent's model took it: never
        // inferred from what the run did after it.
        const delivery = sentInto(stretch.lead.message, turn.live);
        // Its bubble in the card, where the Mate read it; one still queued stands after the card
        // alone, said once.
        // What the crew sent its crewmate there is the crew's line, with no delivery of the reader's.
        const told = crewCardOf(stretch.lead.message);
        if (told !== null && into)
          items.push({
            kind: "crew",
            key: `crew:${stretch.lead.id}`,
            at: stretch.lead.createdAt,
            card: told,
          });
        else if (delivery !== null)
          items.push({
            kind: "person",
            key: `person:${stretch.lead.id}`,
            at: stretch.lead.createdAt,
            message: stretch.lead.message,
            into: delivery,
          });
      }
      const recordInput = {
        stretch,
        answer: turn.answer,
        limitTold: turn.limitTold,
        earlierAnswers: turn.earlierAnswers,
        writing: turn.writing,
        brokeOffEntryId: turn.brokeOff?.entryId ?? null,
        tracked,
        until: turn.live ? null : last.endedAt,
        reading,
        batch,
      };
      const record = remembered(
        cache?.records,
        cache?.generation ?? 0,
        `${turn.key}\u0000${stretch.key}`,
        () => recordReads(recordInput),
        () => stretchRecord({ ...recordInput, pauseRow: null }),
      );
      const built = record;
      // What woke the run is said once, over it (`wokeBy`), never again as its line.
      items.push(
        ...built.items.filter((item) => item.kind !== "task" || !wokeIds.has(item.entry.id)),
      );
      extras.push(...built.rows);
    });
    const paging = input.cardPaging?.[turn.turnId ?? ""] ?? null;
    // An engine Mate's card: the runs it draws, as the engine records them.
    const engineCard = input.runCards[turn.turnId ?? ""];
    // Where a usage limit cut a run of the card and the card went on: its history says the wait,
    // at the seam, and its clock leaves it out (the owner's B5, 2026-10-12).
    let limitWaitMs = 0;
    engineCard?.limitWaits.forEach((wait) => {
      const from = new Date(wait.from).toISOString();
      const to = new Date(wait.to).toISOString();
      limitWaitMs += Math.max(0, wait.to - wait.from);
      // Gone on with another agent, it waited for nothing: its pause says where it went on.
      if (wait.on !== undefined) return;
      const at = items.findIndex((item) => Date.parse(item.at) >= wait.to);
      items.splice(at === -1 ? items.length : at, 0, {
        kind: "event",
        key: `waited:${wait.runId}`,
        at: to,
        event: { type: "waited", from, to },
      });
    });
    const unheld = paging?.hasWork ?? false;
    const refusedOnly = pauses.refusedOnly(turn);
    // A message sent into the run is part of its record: its card holds it, even with no step yet.
    const hasRecord =
      unheld || items.some((item) => item.kind !== "person" || item.into !== undefined);
    // A live run with nothing in its record whose answer is known already is
    // drawn as it will settle: a result that woke the Mate and was answered in
    // one breath flashed a card for a frame, and the answer jumped up as it
    // went (Nova, 2026-09-26).
    const answeredAlone =
      turn.live &&
      !hasRecord &&
      answer !== null &&
      (engineCard?.liveCalls.length ?? batch.open.length) === 0;
    const working = last.live && !answeredAlone;
    // A run an engine Mate answered with words alone is a run all the same: its card says it
    // wrote, live and after a reload (Milo's stress run 5: wake 92's answer stood bare under the
    // answer before it; run 6: a person's "no tools" run lost its "Milo wrote" card).
    const spokeOnly = engineCard !== undefined && answer !== null;
    const carded =
      spokeOnly ||
      (turn.live && !answeredAlone) ||
      hasRecord ||
      pausedHere ||
      turn.interruption !== undefined ||
      turn.brokeOff !== null ||
      turn.interrupted ||
      extras.length > 0;
    /** The run holds chat of its own: lines, a live edge, or a stop. */
    const chatted = hasRecord || working || turn.interruption !== undefined;
    // B5 (the owner, 2026-10-12): a run the usage limit cut has not answered. While the limit
    // holds, its card waits open, its face asleep and its last line in its slot, and goes on in
    // place; no notice stands under it. Only the latest limit, not lifted yet, keeps a card waiting.
    const cutByLimit =
      pausedHere &&
      !refusedOnly &&
      (engineCard === undefined || engineCard.runs.at(-1)?.end?.kind === "usage-limit");
    const waitsOnLimit =
      pause !== null &&
      pause === pauses.latest &&
      pause.resumedAt === null &&
      cutByLimit &&
      hasRecord &&
      !turn.live &&
      input.limit !== undefined &&
      input.limit.kind !== "none";
    const later = turn.live ? [] : turnsAfter(structure, turn.key);
    const outcome = turn.live
      ? null
      : deriveOutcome({
          turn,
          appId: input.appId,
          landed: landedByTurnKey.get(turn.key) ?? [],
          // Its records' count; a turn no record names yet has done nothing.
          activity: engineCard === undefined ? NO_EFFORT : engineCardEffort(engineCard.runs),
          later,
          laterDrew: later.flatMap((each) => input.runCards[each.turnId ?? ""]?.drew ?? []),
          stoodBy,
          cards: placement.cards.get(turn.key),
          ...(unheld ? { unheld } : {}),
          ...(engineCard?.drew === undefined ? {} : { drew: engineCard.drew }),
        });
    // What the result draws under the line: an outcome of what its calls came
    // to alone is said on the line (`outcomeDraws`).
    // A card waiting on the limit is live for it too: its result stands once it settles.
    const result = !waitsOnLimit && outcome !== null && outcomeDraws(outcome) ? outcome : null;

    if (lead === null) {
      // A run nobody wrote to start opens with what woke it, where the
      // person's message would stand (Nova, 2026-09-26: a helper's review
      // came back, and the run it woke began with no word of why) — when it
      // shows anything at all. One that did nothing to see is nothing to
      // announce (the owner, 2026-09-27, of a lone "Background task
      // finished" line: "why does it say here?").
      // Taken even by a run that shows nothing: it was woken all the same.
      if (!carded && answer === null) {
        seams.ended(last.endedAt ?? last.startedAt);
        return;
      }
      seams.before(first.startedAt, first.key);
      wokeFacts =
        woke.length > 0
          ? { key: `woke:${first.key}`, entries: woke, ...backgroundRunSummary(woke) }
          : helper !== null
            ? { key: `woke:${first.key}`, entries: [], ...helperFinishedSummary(helper) }
            : null;
      // What woke it is quoted inside its card where the card holds its lines (the owner,
      // 2026-10-14: the line "floating in space" over its card).
      quoted = wokeFacts !== null && carded && chatted;
      if (wokeFacts !== null && !quoted) {
        const { key, ...facts } = wokeFacts;
        rows.push({ kind: "background", id: key, createdAt: first.startedAt, ...facts });
      }
    }
    // HQ's notice opens its run the same way: quoted inside the card, or its own row with no card.
    const noticeQuoted = noticeLead !== null && carded && chatted;
    if (noticeLead !== null && !noticeQuoted) rows.push(noticeLead.row);
    // A merged Draft's wake is quoted as its notice is, inside the card that holds its lines.
    const runWoke: RunWoke | null =
      noticeQuoted && noticeLead !== null
        ? { kind: "notice", about: noticeLead.about }
        : quoted && wokeFacts !== null
          ? backgroundWoke(wokeFacts)
          : merged !== null && carded && chatted
            ? { kind: "merged", draft: merged }
            : null;
    const quotedDraft =
      runWoke?.kind === "notice"
        ? "service" in runWoke.about
          ? null
          : runWoke.about
        : runWoke?.kind === "merged"
          ? runWoke.draft
          : null;
    const named = placement.drafts
      .get(turn.key)
      ?.filter((draft) => quotedDraft === null || !sameRunDraft(draft, quotedDraft));
    // The pause a card went on from says where it was picked up, over the card that went on.
    const pauseRow = pause !== null && !(carded && chatted && !refusedOnly) ? pause : null;
    if (wentOn && pauseRow !== null) rows.push(pauseRow);
    const { personMs, ...waited } = waitedOn(turn);
    const engineRan = engineCard === undefined ? undefined : engineRanSoFar(engineCard.runs);
    const engineWorked =
      engineRan === undefined || turn.live || engineRan.since !== null
        ? undefined
        : Math.max(0, engineRan.ms - personMs);
    // Words to the person, held or counted by its summary: a run with no call wrote.
    const wrote =
      (paging?.counts.answered ?? false) ||
      answer !== null ||
      items.some((item) => item.kind === "note" && item.message.text.trim().length > 0);
    // How its engine recorded the end of the card's last run, where it has one.
    const lastRun = engineCard?.runs.at(-1);
    const endKind = lastRun?.end?.kind;
    // Whether its Mate is at work on it: its engine card says (`EngineRunCard.atWork`).
    const atWork = engineCard?.atWork === true;
    // Its agent said nothing for a while, as its engine marks it: the card says so in place of its
    // work, its clock going on, since the run is still the agent's.
    const silent = turn.live && engineCard !== undefined ? runSilence(engineCard.runs) : undefined;
    const status: RunStatus = {
      // A run that waits for the limit to reset is not over.
      live: turn.live || waitsOnLimit,
      ...(atWork ? { atWork: true as const } : {}),
      face: pausedHere
        ? input.limit?.kind === "limited"
          ? "paused"
          : "idle"
        : stretchFace({ stretch: last, turn, pausedHere: false }),
      startedAt: first.startedAt,
      endedAt: waitsOnLimit ? null : last.endedAt,
      ...(!turn.live && engineCard !== undefined && ranNone(engineCard.runs)
        ? { neverStarted: true as const }
        : {}),
      ...(turn.brokeOff === null ? {} : { brokeOff: turn.brokeOff }),
      ...(turn.stoppedBy === null ? {} : { stoppedBy: turn.stoppedBy }),
      ...(!turn.live && endKind === "stopped" && lastRun?.endSource === "stop-unanswered"
        ? { stopUnanswered: true as const }
        : {}),
      ...(turn.latest ? { latest: true as const } : {}),
      ...(agentByTurnKey.has(turn.key) ? { agent: agentByTurnKey.get(turn.key)! } : {}),
      ...(cutByLimit || (endKind !== undefined && endKind !== "completed")
        ? { unfinished: true as const }
        : {}),
      ...(turn.interruption === undefined ? {} : { interruption: turn.interruption }),
      ...waited,
      waitedMs: waited.waitedMs + limitWaitMs,
      // Waiting for the reset, its clock stands where the limit cut it.
      ...(waitsOnLimit
        ? {
            waitingSince: last.endedAt ?? pause.createdAt,
            paused: {
              // The live limit's reset, as the pause's notice read it; else its record's.
              resetsAt: input.limit.resetsAt ?? pause.resetsAt,
              ...(pause.provider === undefined ? {} : { provider: pause.provider }),
            },
          }
        : {}),
      // Out of reach, the run's records stop where the Mate was last heard: the card holds there,
      // its clock standing, and says what the notice says (Milo's stress run 6: "Thinking", 0:06 →
      // 0:36, through a planned restart).
      ...(turn.live && input.away != null
        ? { waitingSince: waited.waitingSince ?? input.away.since, away: input.away.words }
        : {}),
      ...(silent === undefined ? {} : { silent }),
      ...(engineWorked === undefined ? {} : { workedMs: engineWorked }),
      ...(engineCard !== undefined && turn.live ? { ran: { ...engineRan!, personMs } } : {}),
      // A question it asked is work too: a run that only asked read "thought". A card not held
      // whole worked when its summary counts a call: its notes alone are no work (it read
      // "worked" after a reload where it had "thought" live).
      worked:
        (paging !== null && Object.keys(paging.counts.calls).length > 0) ||
        items.some(
          (item) =>
            item.kind !== "thought" &&
            item.kind !== "note" &&
            item.kind !== "person" &&
            item.kind !== "crew-seam",
        ) ||
        turn.stretches.some((stretch) =>
          stretch.entries.some(
            (candidate) =>
              (candidate.kind === "work" || candidate.kind === "generic-call") &&
              (isQuestionToolCall(candidate.entry) || candidate.entry.inputQuestions !== undefined),
          ),
        ),
      ...(wrote ? { wrote: true as const } : {}),
      ...(answer?.message.mateAnswerTo === undefined
        ? {}
        : {
            answerTo: mateMessageSenderName({ from: answer.message.mateAnswerTo }),
            ...(answer.message.mateFollowUp === true ? { followedUp: true as const } : {}),
          }),
    };
    worked.set(turn.key, workedMs(status));
    // Who worked and for how long is said once, on the chat's last line,
    // where the Mate's face stands — the live edge while it works, the run's
    // end once it is over. A run with no chat keeps it as a line of its own.
    // A run that failed before it did or said anything is its failure, once, in the danger tone:
    // no name line over nothing but the error. What it did may not be loaded yet: its record says.
    const failedAtOnce =
      !status.live &&
      status.brokeOff !== undefined &&
      status.brokeOff.quiet !== true &&
      answer === null &&
      extras.length === 0 &&
      !unheld &&
      items.every((item) => item.kind === "error");
    if (failedAtOnce && status.brokeOff !== undefined) {
      rows.push({
        kind: "event",
        id: `failed:${first.key}`,
        createdAt: first.startedAt,
        event: {
          type: "failed",
          words:
            status.brokeOff.reason === null
              ? "Didn't start"
              : `Didn't start: ${status.brokeOff.reason}`,
          ...(status.brokeOff.next === null ? {} : { next: status.brokeOff.next }),
          ...(status.latest === true && status.brokeOff.settled !== true
            ? { again: { run: status.brokeOff.run } }
            : {}),
        },
      });
    } else if (carded && (!pausedHere || chatted || extras.length > 0)) {
      const cardStart = rows.length;
      if (!chatted && !pausedHere) {
        rows.push({
          kind: "work-line",
          id: `work-line:${first.key}`,
          createdAt: first.startedAt,
          stretchKey: first.key,
          turnId: first.turnId,
          ...status,
        });
      } else if (chatted) {
        // Not started yet, it says what it does first: never "Thinking" (Milo's stress run sat
        // 22 s "Thinking" while its engine held the run for a snapshot). Sent and not taken up yet,
        // it says the engine's first step already, so its words only ever go forward.
        const starting = engineCard === undefined ? "admission" : engineStartOf(engineCard);
        // A message that waits for its agent is past admission: its session opens.
        const opens = starting === "admission" && lead?.message.waitsFor?.on === "agent";
        const now =
          status.away !== undefined
            ? { kind: "away" as const, words: status.away }
            : waitsOnLimit
              ? {
                  kind: "paused" as const,
                  key:
                    items.findLast((item) => chatItemHasLine(item, input.liveLines))?.key ?? null,
                }
              : working
                ? starting === null
                  ? liveActivity(last, turn.writing, tracked, batch, engineCard?.liveCalls)
                  : { kind: "starting" as const, on: opens ? ("session" as const) : starting }
                : null;
        const drew = engineCard?.drew ?? NO_DREW;
        const source = {
          kind: "record" as const,
          id: `record:${first.key}`,
          createdAt: first.startedAt,
          ...(runWoke === null ? {} : { woke: runWoke }),
          turnKey: turn.key,
          turnId: turn.turnId,
          live: turn.live || waitsOnLimit,
          items,
          now,
          answering: answer !== null,
          ...(drew.length === 0 ? {} : { drew }),
          status,
          outcome,
          ...(named === undefined || named.length === 0 ? {} : { drafts: named }),
        };
        const compacting = source.live && (input.isCompacting ?? false);
        const messages = [
          ...items.flatMap((item) =>
            item.kind === "thought" ? item.messages : item.kind === "note" ? [item.message] : [],
          ),
          ...(now?.kind === "thinking"
            ? now.messages
            : now?.kind === "writing" && now.note !== undefined
              ? [now.note.message]
              : []),
        ];
        // The existing record cache also keeps its finished card. Only this card's coverage and
        // streamed visibility are reads; bytes and other cards' paging never invalidate it.
        const assembled = remembered(
          cache?.records,
          cache?.generation ?? 0,
          `card:${turn.key}`,
          () => [
            source,
            paging,
            compacting,
            ...messages
              .filter((message) => message.streaming)
              .map((message) => input.liveLines?.get(message.id)),
          ],
          () => ({
            items,
            rows: [
              {
                ...source,
                ...assembleRecordCard({
                  ...source,
                  paging,
                  compacting,
                  ...(input.liveLines === undefined ? {} : { liveLines: input.liveLines }),
                }),
              },
            ],
          }),
          sameValue,
        );
        rows.push(...assembled.rows);
      }
      rows.push(...extras);
      if (working) {
        // What runs alongside is the whole run's, however often the person wrote into it.
        const wholeRun: Stretch = {
          ...last,
          entries: turn.stretches.flatMap((stretch) => stretch.entries),
        };
        rows.push({
          kind: "working",
          // The card's own: keyed by its last stretch, it moved to the next
          // card when the person's message became that run's opener, and
          // the list drew rows twice and lost the card's edge (Rhea, run 11).
          id: `working:${first.key}`,
          createdAt: last.startedAt,
          stretchKey: last.key,
          turnKey: turn.key,
          cardKey: first.key,
          incidents: standingIncidents(wholeRun),
        });
      }
      // Settled with no words, what runs alongside becomes the run's result, where it was — its
      // rows under the now line — easing from its height. With words, the result follows them.
      if (result !== null && answer === null) {
        rows.push({
          kind: "outcome",
          id: result.key,
          createdAt: turn.answer?.createdAt ?? last.endedAt ?? last.startedAt,
          outcome: result,
        });
      }
      if (!turn.live && !waitsOnLimit) {
        const jobs = jobsRow(
          turn,
          tracked,
          input.isWorking,
          failureStanding(status) !== "ended",
          input.away?.since,
        );
        if (jobs !== null) rows.push(jobs);
      }
      // A line with nothing under it is no card: one quiet line, not an
      // empty box.
      if (rows.length > cardStart + (chatted ? 0 : 1)) {
        rows.push({
          kind: "card-end",
          id: `card-end:${first.key}`,
          createdAt: rows.at(-1)!.createdAt,
        });
        cardRanges.push([cardStart, rows.length]);
      }
    }

    // With nothing to report, the Mate's last word under the run eases up
    // from where what ran alongside it stood.
    const pages = turnPages(turn);
    const foldsFrom: FoldsFrom | undefined =
      (result !== null && answer === null) || pages.length > 0 || (turn.live && !answeredAlone)
        ? undefined
        : {
            turnKey: turn.key,
            cardKey: first.key,
            cardClosed: !carded || rows.at(-1)?.kind !== "card-end",
          };
    // A provider pause owns its stage where the limit refused the turn before it did anything; a
    // card the limit cut holds its pause itself (B5).
    if (!wentOn && pauseRow !== null) rows.push(pauseRow);
    // What the Mate published for the person stands right above its answer, outside the card.
    for (const page of pages) rows.push(page);
    // Each earlier run's answer stays under the card where it stood; the latest follows them.
    for (const earlier of turn.earlierAnswers) {
      if (turn.limitTold.has(earlier)) continue;
      rows.push({
        kind: "message",
        id: earlier.id,
        createdAt: earlier.createdAt,
        message: earlier.message,
        receipt: null,
        aside: false,
        imageOnly: false,
        showAssistantMeta: true,
      });
    }
    const asks = turnAsks(turn, items, atWork, input, briefs);
    // The answer follows the card, settled or still streaming.
    if (answer !== null) {
      const change = outcome?.changes.at(-1);
      rows.push({
        kind: "message",
        id: answer.id,
        createdAt: answer.createdAt,
        message: answer.message,
        receipt: null,
        aside: false,
        imageOnly: false,
        showAssistantMeta: !answer.message.streaming,
        ...(foldsFrom === undefined ? {} : { foldsFrom }),
        ...(change === undefined ? {} : { change }),
        ...(result === null ? {} : { report: { ...result, workedMs: cardWorkedMs(turn.key) } }),
        ...(status.face === "stopped" ? { cutByStop: true as const } : {}),
      });
    }
    // A refusal about a change stands once under the answer, even if the Mate says nothing of it:
    // the turn's last one, however many times the Mate tried.
    const refusal = turn.stretches
      .flatMap((stretch) => stretch.entries)
      .map((entry) => changeRefusalRow(entry, input.mate, drafts, input.appId))
      .findLast((row) => row !== null);
    if (refusal != null && !atWork) rows.push(refusal);
    // What it asked the person for follows its words: they answer it there.
    for (const ask of asks) rows.push(ask);
    rows.push(...exchanges);
    seams.ended(last.endedAt ?? last.startedAt);
  };

  return emitTurn;
}
