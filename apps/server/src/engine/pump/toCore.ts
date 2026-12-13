/**
 * From the bridge's signals to what the engine takes: the boundaries `decide` reads, the evidence
 * a send waits on, and the live text that is never stored. Pure — the time comes in with each
 * signal — and one per session, as the bridge's fold is.
 *
 * - A turn's signals carry their turn, so `decide` files each on its own run.
 * - Text and reasoning flow live as appends; at an item's close its whole text goes into the
 *   record (16 KiB in the body, all of it as the item's detail when longer). While it streams, its
 *   words so far go into the record every `TEXT_KEPT_EVERY_MS` (`keepText`): a server killed
 *   mid-stream loses no more than that.
 * - Deltas say the turn is alive: at most one `activity` a minute per turn, since every boundary
 *   the actor takes writes a receipt.
 * - A session the engine closed itself is settled by its own effect; any other close is the
 *   session exiting under the engine.
 *
 * @module engine/pump/toCore
 */
import {
  callStep,
  StartAskValue,
  type CallResult,
  type ItemActor,
  type ItemBody,
  type RequestAsk,
  type RequestState,
  type RunId,
  type SpiToolCallImage,
  type ThreadTokenUsageSnapshot,
  type TurnHandle,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import type {
  AppendStream,
  DriverSignal,
  ItemBody as SpiItemBody,
  ItemStatus,
  RequestAsk as SpiRequestAsk,
  RequestCloseHow,
  SessionCloseAsk,
  SessionCloseCause,
  WorkStatus,
} from "../bridge/spi3.ts";
import type { ZeropsActivityResult } from "../../activity/zeropsActivityResult.ts";
import type { ProviderSignal } from "../domain/command.ts";
import { AGENT_TURN_DUE_MS } from "../domain/decide.sessions.ts";
import { boardAskOfCall } from "./boardAsk.ts";
import { mirrorAskOfCall, mirrorSettledOfCall } from "./mirrorAsk.ts";
import { originAskOfCall, originSettledOfCall } from "./originAsk.ts";
import { isRecord, vaultAskOfCall, vaultStoredOfCall, zcpAnswerOfCall } from "./vaultAsk.ts";

const isStartAskValue = Schema.is(StartAskValue);

function startAskOfCall(body: ItemBody): Extract<RequestAsk, { kind: "start" }> | null {
  const requested = zcpAnswerOfCall(body, "zerops_lease")?.requested;
  const start = isRecord(requested) ? requested.start : undefined;
  return isStartAskValue(start) ? { kind: "start", start } : null;
}

/** How long a body's text is in the record; the rest is the item's detail. */
export const ITEM_TEXT_LIMIT = 16 * 1024;
/** A thought's preview in the record. */
export const THOUGHT_PREVIEW = 280;
/** At most one `activity` per turn in this long. */
const ACTIVITY_EVERY_MS = 60_000;
/**
 * How often a streaming item's words so far go into the record: what a kill (SIGKILL, a
 * container restart) can lose. Milo's restart lost a 1,359-character thought it held only here.
 */
export const TEXT_KEPT_EVERY_MS = 2_000;

/** What a send learned from the driver: taken (into which turn), refused, or its session closed. */
export type SendEvidence =
  | {
      readonly _tag: "Accepted";
      readonly as: "opened" | "steered" | "queued";
      /** steered: the turn it joined; queued: the turn it waits behind. */
      readonly into: TurnHandle | null;
    }
  | { readonly _tag: "Refused"; readonly words: string; readonly undelivered: boolean | "unknown" }
  | { readonly _tag: "Closed"; readonly words: string };

/** What goes to the live plane only: never stored. */
export type LiveOp =
  | {
      readonly _tag: "Append";
      readonly key: string;
      readonly stream: AppendStream;
      readonly offset: number;
      readonly text: string;
    }
  | { readonly _tag: "Context"; readonly usage: ThreadTokenUsageSnapshot }
  /** The item closed: its text is in the record now. */
  | { readonly _tag: "Settle"; readonly key: string };

/** The session's own life, for the host. */
export type SessionChange =
  | { readonly _tag: "Opened"; readonly implicit: boolean }
  | { readonly _tag: "Closed"; readonly asked: boolean; readonly words: string };

export interface CoreStep {
  readonly signals: ReadonlyArray<ProviderSignal>;
  readonly evidence: ReadonlyArray<{ readonly turn: TurnHandle; readonly evidence: SendEvidence }>;
  readonly live: ReadonlyArray<LiveOp>;
  readonly session: SessionChange | null;
  /** The pictures a closing call's result carried, by item: the host stores them first. */
  readonly pictures: ReadonlyArray<{
    readonly key: string;
    readonly images: ReadonlyArray<SpiToolCallImage>;
  }>;
}

export interface ToCoreOptions {
  /** The driver's own id for a turn, when it named one. */
  readonly nativeTurn?: (turn: TurnHandle) => string | undefined;
  /** The agent opens a turn of its own to take its finished work's result (Claude). */
  readonly selfTurns?: boolean;
}

export interface ToCore {
  readonly step: (
    signal: DriverSignal,
    now: number,
    credentialFingerprint?: string | null,
  ) => CoreStep;
  /** Background work still alive in this session: an idle close keeps the session for it. */
  readonly liveWork: () => number;
  /**
   * Until when the agent's own finished work waits for the turn the agent opens to take its
   * result: null when none waits, infinite while a turn is open, since the agent takes it after.
   */
  readonly reportDueUntil: () => number | null;
  /**
   * The server stops under the session: each open text item (a note, a thought, a plan) ends cut
   * with the words it streamed, which only this fold holds. Its closes, for the record.
   */
  readonly cutText: (now: number) => ReadonlyArray<ProviderSignal>;
  /** Each open text item's words so far, where they grew since the record last took them. */
  readonly keepText: (now: number) => ReadonlyArray<ProviderSignal>;
  /** An open text item streamed words the record does not hold yet. */
  readonly unkept: () => boolean;
  /** What it holds now, for its bounds: open items, their streams, the turns it remembers. */
  readonly retained: () => {
    readonly items: number;
    readonly text: number;
    readonly turns: number;
  };
}

/** Turns remembered for whom a self turn reports on; closed item keys remembered for repeats. */
const KEPT_TURNS = 64;
const KEPT_CLOSED_KEYS = 512;
/**
 * How long finished work waits for the turn its agent opens to take the result, once no turn is
 * open: Claude opens it within seconds; one that never comes, or one turn that took several
 * results, holds nothing longer.
 */
export const REPORT_TURN_GRACE_MS = AGENT_TURN_DUE_MS;
const TEXT_KINDS: ReadonlySet<string> = new Set(["text", "reasoning", "plan"]);

/** Sets a key, the oldest going once the map holds more than `cap`. */
const keep = <V>(map: Map<string, V>, key: string, value: V, cap: number) => {
  map.delete(key);
  map.set(key, value);
  if (map.size > cap) map.delete(map.keys().next().value!);
};

interface ItemState {
  readonly turn: TurnHandle;
  readonly by: ItemActor;
  body: SpiItemBody;
  status: ItemStatus;
  readonly text: Map<AppendStream, string>;
  /** The body last given to `decide`, so a repeat is not told again. */
  told: string | null;
  closed: boolean;
  /** How many characters of its streams the record holds. */
  kept: number;
}

/** How many characters an item streamed, over all its streams. */
const streamed = (item: ItemState): number => {
  let length = 0;
  for (const text of item.text.values()) length += text.length;
  return length;
};

/** An open text item whose words the record does not hold yet. */
const holdsUnkept = (item: ItemState): boolean =>
  !item.closed &&
  item.status === "running" &&
  TEXT_KINDS.has(item.body.kind) &&
  streamed(item) !== item.kept;

const ASKED_CLOSES: ReadonlySet<SessionCloseCause> = new Set<SessionCloseAsk>([
  "rotate",
  "asked",
  "idle",
  "shutdown",
]);

const LIVE_WORK: ReadonlySet<WorkStatus> = new Set(["running", "waiting", "idle"]);

const CLOSE_WORDS: Record<string, string> = {
  "stopped-turn": "The session closed with the stopped turn.",
  "process-exit": "The agent's process exited.",
  "open-failed": "The session could not open.",
  unknown: "The session closed.",
};

export const makeToCore = (options: ToCoreOptions = {}): ToCore => {
  const items = new Map<string, ItemState>();
  const liveWork = new Set<string>();
  /** Turns the engine sent, by handle: a self turn reports on the run whose work just ended. */
  const engineTurns = new Map<string, true>();
  /** Items the record holds, with the state they closed in: a repeat of that end is not told. */
  const closedKeys = new Map<string, ItemStatus>();
  const selfReports = new Map<string, RunId | null>();
  let lastEndedWorkOrigin: string | null = null;
  /**
   * The agent's own work that ended between turns, in the order it ended: the next turn the agent
   * opens itself takes its results in (Claude hands what finished over at once), so that turn
   * names them as what woke it. Work that ended while a turn ran was that turn's to take in, and
   * a turn the engine sent takes every one before it in with its message.
   */
  const endedBetween: string[] = [];
  const openTurns = new Set<string>();
  /**
   * The agent's own work that ended with no turn taken its result yet: Claude hands each over in a
   * turn it opens itself, one at a time; `since`: no turn open since.
   */
  let reportDue: { count: number; since: number | null } | null = null;
  const lastActivity = new Map<string, number>();
  /**
   * The session's last context reading: a turn's end keeps where it stood. Null after a
   * compaction whose size is unknown: the reading before it no longer holds.
   */
  let lastContext: ThreadTokenUsageSnapshot | null | undefined;
  let markers = 0;

  const reportsOn = (): RunId | null => {
    if (lastEndedWorkOrigin === null) return null;
    if (engineTurns.has(lastEndedWorkOrigin)) return lastEndedWorkOrigin as RunId;
    return selfReports.get(lastEndedWorkOrigin) ?? null;
  };

  const step = (
    signal: DriverSignal,
    now: number,
    credentialFingerprint?: string | null,
  ): CoreStep => {
    const signals: Array<ProviderSignal> = [];
    const evidence: Array<{ readonly turn: TurnHandle; readonly evidence: SendEvidence }> = [];
    const live: Array<LiveOp> = [];
    const pictures: Array<CoreStep["pictures"][number]> = [];
    let session: SessionChange | null = null;

    const marker = (turn: TurnHandle | undefined, kind: string, reason?: string) => {
      if (turn === undefined) return;
      markers += 1;
      const body: ItemBody = {
        kind: "marker",
        marker: reason === undefined ? { kind } : { kind, reason },
      };
      signals.push({
        kind: "item-closed",
        turn,
        key: `${signal.session}.n${markers}`,
        by: { kind: "engine" },
        body,
      });
    };

    switch (signal.type) {
      case "session.opened":
        session = { _tag: "Opened", implicit: signal.implicit };
        lastContext = undefined;
        break;
      case "session.cursor":
        // ProviderService keeps the binding's cursor; the next open resumes from it.
        break;
      case "agent.caught-up":
        // Every finished result reached the agent, however many one turn took.
        reportDue = null;
        endedBetween.length = 0;
        signals.push({ kind: "agent-caught-up" });
        break;
      case "session.closed": {
        const asked = ASKED_CLOSES.has(signal.cause);
        const words = signal.words ?? CLOSE_WORDS[signal.cause] ?? CLOSE_WORDS.unknown!;
        session = { _tag: "Closed", asked, words };
        liveWork.clear();
        openTurns.clear();
        reportDue = null;
        // Nothing of a closed session's work reaches a later turn: a turn the agent opens of its
        // own schedule after it reports on no run (Milo's cron reply was filed under a helpers run
        // the person had stopped four turns before, whose helpers' end was the last remembered).
        lastEndedWorkOrigin = null;
        endedBetween.length = 0;
        if (!asked) signals.push({ kind: "session-exited", reason: words });
        break;
      }
      case "send.accepted":
        evidence.push({
          turn: signal.turn,
          evidence: { _tag: "Accepted", as: signal.as, into: signal.into ?? null },
        });
        break;
      case "send.refused":
        evidence.push({
          turn: signal.turn,
          evidence: { _tag: "Refused", words: signal.words, undelivered: signal.undelivered },
        });
        break;
      case "turn.opened": {
        openTurns.add(signal.turn);
        if (reportDue !== null) {
          if (signal.origin === "self") reportDue.count -= 1;
          reportDue = reportDue.count > 0 ? { count: reportDue.count, since: null } : null;
        }
        if (signal.origin === "engine") keep(engineTurns, signal.turn, true, KEPT_TURNS);
        const reports = signal.origin === "self" ? reportsOn() : null;
        if (signal.origin === "self") keep(selfReports, signal.turn, reports, KEPT_TURNS);
        const woken = endedBetween.splice(0);
        signals.push({
          kind: "turn-started",
          turn: signal.turn,
          origin: signal.origin,
          providerTurnId: options.nativeTurn?.(signal.turn) ?? null,
          ...(signal.origin === "self"
            ? { reportsOn: reports, ...(woken.length === 0 ? {} : { wokenBy: woken }) }
            : {}),
        });
        break;
      }
      case "turn.ended":
        lastActivity.delete(signal.turn);
        openTurns.delete(signal.turn);
        if (reportDue !== null && openTurns.size === 0) reportDue.since = now;
        signals.push({
          kind: "turn-ended",
          turn: signal.turn,
          outcome:
            signal.outcome.kind === "usage-limited" && credentialFingerprint
              ? { ...signal.outcome, credentialFingerprint }
              : signal.outcome,
          source: signal.source,
          ...(signal.costUsd === undefined ? {} : { costUsd: signal.costUsd }),
          ...(lastContext === undefined ? {} : { context: lastContext }),
        });
        break;
      case "item.upsert": {
        const settled = closedKeys.get(signal.item);
        if (
          settled !== undefined &&
          (settled === signal.status || TEXT_KINDS.has(signal.body.kind))
        ) {
          // The same end said again (or a text whose words the record already holds).
          break;
        }
        let item = items.get(signal.item);
        const first = item === undefined;
        if (item === undefined) {
          item = {
            turn: signal.turn,
            by:
              signal.helper === undefined
                ? { kind: "mate" }
                : { kind: "helper", helperId: signal.helper },
            body: signal.body,
            status: signal.status,
            text: new Map(),
            told: null,
            closed: false,
            kept: 0,
          };
          items.set(signal.item, item);
        }
        item.body = signal.body;
        item.status = signal.status;
        const closing = signal.status !== "running";
        const { body, detail, pictures: images } = engineBody(item, now);
        const afterEnd = signal.afterEnd === true ? { afterEnd: true as const } : {};
        const told = JSON.stringify(body);
        if (closing && !first && item.closed && told === item.told) {
          // The same end said again: the record already holds it.
        } else if (closing) {
          item.closed = true;
          signals.push({
            kind: "item-closed",
            turn: item.turn,
            key: signal.item,
            by: item.by,
            body,
            ...(detail === undefined ? {} : { detail }),
            ...afterEnd,
          });
          // A call that asked the person opens the ask on its turn. The person answers on its card.
          const asked =
            vaultAskOfCall(body) ??
            originAskOfCall(body) ??
            mirrorAskOfCall(body) ??
            boardAskOfCall(body) ??
            startAskOfCall(body);
          if (asked !== null) {
            signals.push({
              kind: "request-opened",
              turn: item.turn,
              key: `${asked.kind}:${asked.kind === "start" ? asked.start.id : signal.item}`,
              ask: asked,
            });
          }
          // A call that stored values answers the asks for them.
          const stored = vaultStoredOfCall(body);
          if (stored !== null) signals.push({ kind: "vault-stored", ...stored });
          // A call that finds an asked origin already connected, or withdraws an ask, settles it.
          const settled = originSettledOfCall(body);
          if (settled !== null) signals.push({ kind: "origin-settled", ...settled });
          // A call that finds the repository already on GitHub, or withdraws its ask, settles it.
          const mirrored = mirrorSettledOfCall(body);
          if (mirrored !== null) signals.push({ kind: "mirror-settled", ...mirrored });
          if (images !== undefined) pictures.push({ key: signal.item, images });
          live.push({ _tag: "Settle", key: signal.item });
          // The record holds it now: its text and state are let go.
          items.delete(signal.item);
          keep(closedKeys, signal.item, signal.status, KEPT_CLOSED_KEYS);
        } else if (first) {
          signals.push({
            kind: "item-opened",
            turn: item.turn,
            key: signal.item,
            by: item.by,
            body,
            ...afterEnd,
          });
        } else if (told !== item.told) {
          signals.push({
            kind: "item-updated",
            turn: item.turn,
            key: signal.item,
            body,
            ...afterEnd,
          });
        }
        item.told = told;
        break;
      }
      case "item.append": {
        const item = items.get(signal.item);
        live.push({
          _tag: "Append",
          key: signal.item,
          stream: signal.stream,
          offset: signal.at,
          text: signal.text,
        });
        if (item === undefined) break;
        // Only a text item's record reads its streams (`engineBody`): a call's output is live
        // only, so the fold holds none of it. An item's kind is its driver's item type
        // (`bridge/translate.ts` `itemBody`), the same on every step of the item.
        if (TEXT_KINDS.has(item.body.kind)) {
          const before = item.text.get(signal.stream) ?? "";
          // The offset places the text: one replayed never doubles what is there.
          item.text.set(
            signal.stream,
            signal.at <= before.length
              ? before.slice(0, signal.at) + signal.text
              : before + signal.text,
          );
        }
        const last = lastActivity.get(item.turn);
        if (last === undefined || now - last >= ACTIVITY_EVERY_MS) {
          lastActivity.set(item.turn, now);
          signals.push({ kind: "activity", turn: item.turn });
        }
        break;
      }
      case "work.upsert":
        if (LIVE_WORK.has(signal.status)) liveWork.add(signal.work);
        else {
          const ended = liveWork.delete(signal.work);
          if (signal.origin !== "unknown") lastEndedWorkOrigin = signal.origin;
          if (ended && signal.helper === undefined && openTurns.size === 0)
            endedBetween.push(signal.work);
          // A helper's own work reports to its helper; the agent's own wakes the agent.
          if (ended && options.selfTurns === true && signal.helper === undefined)
            reportDue = {
              count: (reportDue?.count ?? 0) + 1,
              since: openTurns.size > 0 ? null : now,
            };
        }
        signals.push({
          kind: "work-upserted",
          work: signal.work,
          origin: signal.origin,
          workKind: signal.kind,
          status: signal.status,
          ...(signal.title === undefined ? {} : { title: signal.title }),
          ...(signal.helper === undefined ? {} : { helper: signal.helper }),
          ...(signal.call === undefined ? {} : { call: signal.call }),
          ...(signal.report === undefined ? {} : { report: signal.report }),
        });
        break;
      case "request.opened":
        if (signal.item !== undefined && items.delete(signal.item)) {
          // The question takes the place of the message that asked it: its words are the ask's,
          // and nothing that item says later is a note.
          live.push({ _tag: "Settle", key: signal.item });
          keep(closedKeys, signal.item, "completed", KEPT_CLOSED_KEYS);
        }
        signals.push({
          kind: "request-opened",
          ...(signal.turn === undefined ? {} : { turn: signal.turn }),
          ...(signal.byHelper === undefined ? {} : { byHelper: true }),
          key: signal.request,
          ask: engineAsk(signal.ask),
          ...(signal.item === undefined ? {} : { item: signal.item }),
        });
        break;
      case "request.closed":
        signals.push({
          kind: "request-closed",
          key: signal.request,
          state: closedState(signal.how),
        });
        break;
      case "usage.context":
        live.push({ _tag: "Context", usage: signal.usage });
        lastContext = signal.usage;
        break;
      case "usage.limit":
        signals.push({
          kind: "usage-limit",
          ...(credentialFingerprint ? { credentialFingerprint } : {}),
          ...(signal.turn === undefined ? {} : { turn: signal.turn }),
          ...(signal.window === undefined ? {} : { window: signal.window }),
          resetsAt: resetTime(signal.resetsAt),
          parks: signal.effect === "parks-turn",
        });
        break;
      case "context.compacted":
        if (signal.afterTokens === undefined) lastContext = null;
        else if (lastContext?.usedTokens !== signal.afterTokens)
          lastContext = { ...windowsOf(lastContext), usedTokens: signal.afterTokens };
        marker(signal.turn, "compacted");
        break;
      case "plan.updated":
        marker(signal.turn, "plan", signal.explanation ?? signal.proposal);
        break;
      case "notice":
        if (signal.level === "error") marker(signal.turn, "error", signal.words);
        break;
    }
    return { signals, evidence, live, session, pictures };
  };

  const cutText = (now: number): ReadonlyArray<ProviderSignal> => {
    const closes: Array<ProviderSignal> = [];
    for (const [key, item] of items) {
      if (item.closed || item.status !== "running" || !TEXT_KINDS.has(item.body.kind)) continue;
      item.status = "cut";
      const { body, detail } = engineBody(item, now);
      closes.push({
        kind: "item-closed",
        turn: item.turn,
        key,
        by: item.by,
        body,
        ...(detail === undefined ? {} : { detail }),
      });
      items.delete(key);
      keep(closedKeys, key, "cut", KEPT_CLOSED_KEYS);
    }
    return closes;
  };

  const keepText = (now: number): ReadonlyArray<ProviderSignal> => {
    const kept: Array<ProviderSignal> = [];
    for (const [key, item] of items) {
      if (!holdsUnkept(item)) continue;
      item.kept = streamed(item);
      const { body, detail } = engineBody(item, now);
      item.told = JSON.stringify(body);
      kept.push({
        kind: "item-updated",
        turn: item.turn,
        key,
        body,
        ...(detail === undefined ? {} : { detail }),
      });
    }
    return kept;
  };

  return {
    step,
    cutText,
    keepText,
    unkept: () => [...items.values()].some(holdsUnkept),
    liveWork: () => liveWork.size,
    reportDueUntil: () =>
      reportDue === null
        ? null
        : reportDue.since === null
          ? Number.POSITIVE_INFINITY
          : reportDue.since + REPORT_TURN_GRACE_MS,
    retained: () => ({
      items: items.size,
      text: [...items.values()].reduce((sum, item) => sum + item.text.size, 0),
      turns: engineTurns.size + selfReports.size + lastActivity.size,
    }),
  };
};

const resetTime = (resetsAt: string): number | null => {
  if (resetsAt === "unknown") return null;
  const at = Date.parse(resetsAt);
  return Number.isNaN(at) ? null : at;
};

const closedState = (how: RequestCloseHow): Exclude<RequestState, "open"> => {
  switch (how) {
    case "answered":
      return "answered";
    case "cancelled":
      return "dismissed";
    default:
      return "lapsed";
  }
};

const engineAsk = (ask: SpiRequestAsk): RequestAsk =>
  ask.kind === "approval"
    ? { kind: "approval", requestKind: ask.requestType, detail: ask.detail ?? "" }
    : { kind: "question", questions: [...ask.questions], dismissible: ask.dismissible === true };

const CALL_STATES: Record<ItemStatus, string> = {
  running: "running",
  completed: "done",
  failed: "failed",
  declined: "declined",
  unreturned: "unreturned",
  stopped: "stopped",
  cut: "stopped",
  withdrawn: "stopped",
};

/** A result as the record holds it until its pictures are references. */
const withoutPictures = ({ images: _images, ...result }: ZeropsActivityResult): CallResult =>
  result;

const capped = (text: string): { readonly text: string; readonly detail?: string } =>
  text.length > ITEM_TEXT_LIMIT ? { text: text.slice(0, ITEM_TEXT_LIMIT), detail: text } : { text };

/** The record's body for an item: its text so far, its state, and the rest as detail. */
const engineBody = (
  item: ItemState,
  now: number,
): {
  readonly body: ItemBody;
  readonly detail?: string;
  readonly pictures?: ReadonlyArray<SpiToolCallImage>;
} => {
  const streaming = item.status === "running";
  const endedAt = streaming ? null : now;
  const body = item.body;
  switch (body.kind) {
    case "text":
    case "plan": {
      const said = item.text.get(body.kind) ?? item.text.get("text") ?? "";
      // A withdrawn text closes with no words, which no client draws, and the whole text kept
      // beside a long one (its detail) is emptied with it.
      if (item.status === "withdrawn")
        return {
          body: { kind: "note", text: "", streaming, answer: false },
          ...(said.length > ITEM_TEXT_LIMIT ? { detail: "" } : {}),
        };
      const { text, detail } = capped(said);
      return {
        body: { kind: "note", text, streaming, answer: false },
        ...(detail === undefined ? {} : { detail }),
      };
    }
    case "reasoning": {
      const all = item.text.get("reasoning") ?? "";
      return {
        body: {
          kind: "thought",
          preview: all.slice(0, THOUGHT_PREVIEW),
          length: all.length,
          streaming,
        },
        ...(all.length > THOUGHT_PREVIEW ? { detail: all } : {}),
      };
    }
    case "compaction":
      return { body: { kind: "marker", marker: { kind: "compacted" } } };
    case "error":
      return { body: { kind: "marker", marker: { kind: "error", reason: body.words } } };
    case "tool":
    case "other": {
      const call = body.kind === "tool" ? body.call : undefined;
      const facts = body.kind === "tool" ? body.facts : undefined;
      const result = facts?.result;
      // A driver's title for an MCP call names only its kind or its tool (Claude's and Codex's
      // "MCP tool call", Codex's "server · tool", an ACP agent's tool name), never what it does:
      // no words. Every client then says it by its tool (its `presentation`, a Zerops call's own).
      const mcp =
        call?.server !== undefined || (body.kind === "tool" && body.toolKind === "mcp_tool_call");
      return {
        body: {
          kind: "call",
          step: body.kind === "tool" ? callStep(body.toolKind, facts ?? {}, body.title) : "tool",
          tool: {
            name: call?.name ?? body.title ?? (body.kind === "tool" ? body.toolKind : "tool"),
            ...(call?.server === undefined ? {} : { server: call.server }),
          },
          words: mcp ? null : (body.title ?? null),
          state: CALL_STATES[item.status] as Extract<ItemBody, { kind: "call" }>["state"],
          endedAt,
          ...(body.kind === "tool" && body.presentation !== undefined
            ? { presentation: body.presentation }
            : {}),
          ...(facts?.line === undefined ? {} : { input: facts.line }),
          ...(facts?.shows === undefined ? {} : { shows: facts.shows }),
          ...(facts?.timing === undefined ? {} : { timing: facts.timing }),
          // Its pictures go to the asset store first (`pictures`): the record holds references.
          ...(result === undefined ? {} : { result: withoutPictures(result) }),
        },
        ...(result?.images === undefined || result.images.length === 0
          ? {}
          : { pictures: result.images }),
      };
    }
  }
};

/** A reading's windows and compaction point, which a compaction leaves as they were. */
const windowsOf = (usage: ThreadTokenUsageSnapshot | null | undefined) =>
  usage == null
    ? {}
    : {
        ...(usage.maxTokens === undefined ? {} : { maxTokens: usage.maxTokens }),
        ...(usage.autoCompactWindow === undefined
          ? {}
          : { autoCompactWindow: usage.autoCompactWindow }),
        ...(usage.autoCompactThreshold === undefined
          ? {}
          : { autoCompactThreshold: usage.autoCompactThreshold }),
        ...(usage.compactsAutomatically === undefined
          ? {}
          : { compactsAutomatically: usage.compactsAutomatically }),
      };
