/**
 * The driver bridge: a pure fold from one conversation thread's legacy
 * `ProviderRuntimeEvent` stream, interleaved with the commands the engine
 * sent, into SPI 3.0 signals (`spi3.ts`).
 *
 * The host (effectful, not here) subscribes to ProviderService's stream,
 * filters it to the thread, records each command and its result, and feeds
 * both in the order it saw them. Everything driver-specific the fold does is
 * read from `capabilities.ts`; it never calls anything, never reads a clock,
 * and the same log always gives the same signals.
 *
 * What it guarantees:
 * - one `turn.ended` per opened turn, with the source of that end — the agent,
 *   a Stop the agent confirmed, a Stop it did not, or the bridge's inference
 *   from a crash, a close or the next turn;
 * - every item, request and piece of work has an app key, never a native id;
 * - a late item never reopens a turn: it carries `afterEnd`;
 * - only a driver's resolution emits `request.closed`. The bridge forgets dead callbacks
 *   and the engine decides which questions survive the turn or session.
 * - an open call closes `unreturned` when its turn ends. When a session closes, live work
 *   ends `lost` (`stopped` on Stop) and a resting helper ends `completed` (`workEndAtClose`).
 *
 * Its state lives in memory: a host restart kills every driver process, so the
 * engine's own boot ends what was open and a new session starts a new fold.
 */
import {
  classifyTaskAgentKind,
  isToolLifecycleItemType,
  type ProviderRuntimeEvent,
  type ProviderUsageLimitBlock,
  type RuntimeErrorClass,
  type RuntimeTaskStatus,
  type SpiEvent,
  WORK_ALIVE,
  WORK_ENDED,
  workEndAtClose,
} from "@t3tools/contracts";

import { applyToolCall } from "../../spi/toolCall.ts";
import { callFacts } from "./callFacts.ts";
import { DRIVER_CAPABILITIES } from "./capabilities.ts";
import type {
  AppendStream,
  BridgeDriver,
  DriverSignal,
  EngineCommand,
  FailureClass,
  ItemBody,
  ItemKey,
  ItemStatus,
  RequestCloseHow,
  RequestKey,
  ResponseKey,
  SessionCloseAsk,
  SessionCloseCause,
  SessionId,
  SignalBody,
  TurnEndSource,
  TurnHandle,
  TurnOutcome,
  Unknown,
  WorkKey,
  WorkKind,
  WorkStatus,
} from "./spi3.ts";

export type BridgeInput = { readonly kind: "event"; readonly event: SpiEvent } | EngineCommand;

export interface TranslatorOptions {
  readonly driver: BridgeDriver;
  /** The ProviderService thread the conversation's sessions run on. */
  readonly threadId: string;
}

/** An input the fold could not place, kept for logs and tests; it emits nothing. */
interface DroppedInput {
  readonly reason: "no-session" | "other-thread" | "no-turn" | "unknown-turn" | "unknown-work";
  readonly type: string;
}

/** What the host answers a request with: the driver's own id, and which call takes the answer. */
export interface NativeRequest {
  readonly id: string;
  readonly kind: "approval" | "question";
}

export interface Translator {
  readonly step: (input: BridgeInput) => ReadonlyArray<DriverSignal>;
  readonly dropped: () => ReadonlyArray<DroppedInput>;
  /**
   * The driver's own id for a turn, once the driver named it: what an interrupt is sent for. A
   * message the driver took into a running turn has that turn's id.
   */
  readonly nativeTurn: (turn: TurnHandle) => string | undefined;
  /** The driver's task id of a piece of work that has not ended. */
  readonly nativeWork: (work: WorkKey) => string | undefined;
  /** An open request's native id and kind; none once it closed: nothing can take an answer. */
  readonly nativeRequest: (key: RequestKey) => NativeRequest | undefined;
  /** The item the session's call of this native id made, while its turn is remembered. */
  readonly itemOfNative: (nativeId: string) => ItemKey | undefined;
  /** What the fold holds now, for its bounds: it never grows with a session's length. */
  readonly retained: () => {
    readonly turns: number;
    readonly items: number;
    readonly requests: number;
    readonly dropped: number;
  };
}

/** Ended turns a session remembers, for what arrives after their end. */
const KEPT_ENDED_TURNS = 8;
/** Inputs it could not place, remembered for logs and tests. */
const KEPT_DROPPED = 100;

/** The whole log at once. */
export function translate(
  options: TranslatorOptions,
  inputs: ReadonlyArray<BridgeInput>,
): ReadonlyArray<DriverSignal> {
  const translator = makeTranslator(options);
  return inputs.flatMap((input) => translator.step(input));
}

// ── state ───────────────────────────────────────────────────────────

type TurnPhase =
  /** Sent, its turn not seen yet. */
  | "pending"
  /** Bound to a native turn the driver runs after the open one (Codex). */
  | "queued"
  | "open"
  | "ended"
  /** Joined another turn (a steer); it has no end of its own. */
  | "joined"
  /** Never reached a turn: the send failed or its session closed first. */
  | "refused";

interface TurnState {
  readonly handle: TurnHandle;
  readonly session: SessionState;
  phase: TurnPhase;
  native?: string;
  joinedInto?: TurnHandle;
  /**
   * The driver took it into a turn that had ended before the driver's word came: it runs as the
   * next turn the driver opens, the driver's own start or not.
   */
  takenLate?: true;
  accepted: boolean;
  stopAsked: boolean;
  lastError?: { readonly class?: RuntimeErrorClass; readonly words: string };
  blocked?: ProviderUsageLimitBlock | undefined;
  itemCount: number;
  readonly responses: Map<string, ResponseKey>;
  /** Items the bridge made for deltas that name no item (ACP reasoning). */
  readonly synthetic: Map<AppendStream, ItemState>;
  readonly parkedWindows: Set<string>;
  /** The plans it proposed, by the call that did and by their text: one is said once. */
  readonly plans: Set<string>;
}

interface ItemState {
  readonly key: ItemKey;
  readonly turn: TurnState;
  body: ItemBody;
  status: ItemStatus;
  response?: ResponseKey;
  helper?: WorkKey;
  readonly offsets: Map<AppendStream, number>;
}

interface WorkState {
  readonly key: WorkKey;
  /** The task id its events name it by now: what stops it alone. */
  native?: string;
  origin: TurnHandle | Unknown;
  kind?: WorkKind;
  status?: WorkStatus;
  title?: string | undefined;
  /** The helper whose own tool started it; none: the Mate's. */
  helper?: WorkKey;
  /** The call that started it: the command sent to the background, the helper's launch. */
  call?: ItemKey;
  /** What it said as it ended, in a line. */
  report?: string;
}

interface RequestState {
  readonly key: RequestKey;
  readonly session: SessionState;
  readonly turn?: TurnState;
  readonly kind: NativeRequest["kind"];
  readonly native?: string;
  /** Asked by a helper, or by work after its turn: its turn's end leaves it waiting. */
  readonly byHelper?: true;
}

interface SessionState {
  readonly key: SessionId;
  phase: "opening" | "open" | "closed";
  readonly from: "fresh" | "resume" | "seeded";
  closeAsked?: SessionCloseAsk;
  /** Its own process has spoken: every adapter tells its start or state before its exit. */
  announced: boolean;
  sawProcessExit: boolean;
  lastResume?: string;
  open?: TurnState | undefined;
  last?: TurnState | undefined;
  readonly nativeTurns: Map<string, TurnState>;
  /** Sends not yet bound to a turn, oldest first. */
  readonly pending: Array<TurnState>;
  readonly items: Map<string, ItemState>;
  readonly work: Map<string, WorkState>;
  workCount: number;
  readonly requests: Map<string, RequestState>;
  requestCount: number;
  selfCount: number;
  /** Its turns that ended (or never began), oldest first: the oldest are forgotten. */
  readonly ended: Array<TurnState>;
}

// ── the fold ────────────────────────────────────────────────────────

export function makeTranslator(options: TranslatorOptions): Translator {
  const caps = DRIVER_CAPABILITIES[options.driver];
  const turns = new Map<TurnHandle, TurnState>();
  const requestsByKey = new Map<RequestKey, RequestState>();
  const dropped: Array<DroppedInput> = [];
  let session: SessionState | undefined;
  let seq = 0;
  let out: Array<DriverSignal> = [];

  const emit = (into: SessionState, body: SignalBody) => {
    seq += 1;
    out.push({ session: into.key, seq, ...body } as DriverSignal);
  };
  const drop = (reason: DroppedInput["reason"], type: string) => {
    dropped.push({ reason, type });
    if (dropped.length > KEPT_DROPPED) dropped.shift();
  };

  const newSession = (key: SessionId, from: SessionState["from"]): SessionState => ({
    key,
    phase: "opening",
    from,
    announced: false,
    sawProcessExit: false,
    nativeTurns: new Map(),
    pending: [],
    items: new Map(),
    work: new Map(),
    workCount: 0,
    requests: new Map(),
    requestCount: 0,
    selfCount: 0,
    ended: [],
  });

  const newTurn = (handle: TurnHandle, owner: SessionState): TurnState => {
    const turn: TurnState = {
      handle,
      session: owner,
      phase: "pending",
      accepted: false,
      stopAsked: false,
      itemCount: 0,
      responses: new Map(),
      synthetic: new Map(),
      parkedWindows: new Set(),
      plans: new Set(),
    };
    turns.set(handle, turn);
    return turn;
  };

  const noteResume = (owner: SessionState, resume: unknown) => {
    if (resume === undefined) return;
    const encoded = JSON.stringify(resume);
    if (encoded === owner.lastResume) return;
    owner.lastResume = encoded;
    emit(owner, { type: "session.cursor", resume: { driver: options.driver, data: resume } });
  };

  // ── turns ──

  const openTurn = (turn: TurnState, origin: "engine" | "self") => {
    const owner = turn.session;
    if (owner.open !== undefined && owner.open !== turn) {
      endTurn(
        owner.open,
        { kind: "unknown", words: "Another turn opened before this one ended." },
        "inferred-from-next-turn",
      );
    }
    removePending(turn);
    turn.phase = "open";
    owner.open = turn;
    owner.last = turn;
    emit(owner, { type: "turn.opened", turn: turn.handle, origin });
    if (origin === "engine" && !turn.accepted) {
      turn.accepted = true;
      emit(owner, { type: "send.accepted", turn: turn.handle, as: "opened" });
    }
  };

  const removePending = (turn: TurnState) => {
    const index = turn.session.pending.indexOf(turn);
    if (index >= 0) turn.session.pending.splice(index, 1);
  };

  const workIsLive = (owner: SessionState, key: WorkKey | undefined) => {
    if (key === undefined) return false;
    for (const work of owner.work.values()) {
      if (work.key === key) {
        return work.status === undefined || WORK_ALIVE.has(work.status);
      }
    }
    return false;
  };

  const endTurn = (
    turn: TurnState,
    outcome: TurnOutcome,
    source: TurnEndSource,
    costUsd?: number,
  ) => {
    if (turn.phase !== "open") return;
    const owner = turn.session;
    // Open items close with the turn: a call never came back, text stopped
    // where it was. A helper's call outlives the turn while its helper works.
    // Text the driver streamed under no item of its own (Claude's thinking) closes with it too: a
    // Stop that cut such a thought recorded it empty (Milo, D7).
    for (const item of [...owner.items.values(), ...turn.synthetic.values()]) {
      if (item.turn !== turn || item.status !== "running") continue;
      if (item.body.kind === "tool") {
        if (workIsLive(owner, item.helper)) continue;
        upsertItem(item, "unreturned");
      } else {
        upsertItem(item, outcome.kind === "completed" ? "completed" : "cut");
      }
    }
    turn.synthetic.clear();
    for (const request of owner.requests.values()) {
      if (request.turn === turn && request.byHelper !== true) forgetRequest(request);
    }
    turn.phase = "ended";
    if (owner.open === turn) owner.open = undefined;
    emit(owner, {
      type: "turn.ended",
      turn: turn.handle,
      outcome,
      source,
      ...(costUsd === undefined ? {} : { costUsd }),
    });
    remember(turn);
  };

  /** A turn that is over is kept for what arrives late, until newer ones push it out. */
  const remember = (turn: TurnState) => {
    const owner = turn.session;
    owner.ended.push(turn);
    while (owner.ended.length > KEPT_ENDED_TURNS) forget(owner.ended.shift()!);
  };

  const forget = (turn: TurnState) => {
    const owner = turn.session;
    turns.delete(turn.handle);
    if (turn.native !== undefined && owner.nativeTurns.get(turn.native) === turn) {
      owner.nativeTurns.delete(turn.native);
    }
    for (const [id, item] of owner.items) if (item.turn === turn) owner.items.delete(id);
    // Work not ended outlives its turn's memory, a resting helper too: the agent may address it
    // again, and its next word must name the same work.
    for (const [id, work] of owner.work) {
      if (work.origin === turn.handle && work.status !== undefined && WORK_ENDED.has(work.status)) {
        owner.work.delete(id);
      }
    }
  };

  /** Who ended an interrupted turn: the agent on its own, or a Stop it did or did not confirm. */
  const stopSource = (turn: TurnState): TurnEndSource => {
    if (!turn.stopAsked) return "agent";
    return caps.interrupt.confirmedByAgent ? "stop-confirmed" : "stop-asked";
  };

  const afterStop = (turn: TurnState) => {
    // Claude's Stop closes the whole session: the CLI and every helper die.
    if (turn.stopAsked && caps.interrupt.closesSession && turn.session.phase !== "closed") {
      closeSession(turn.session, "stopped-turn");
    }
  };

  const failureOutcome = (turn: TurnState, words: string, terminalReason?: string): TurnOutcome => {
    const said = turn.lastError;
    if (terminalReason === "usage_limit" || said?.class === "usage_limit") {
      return {
        kind: "usage-limited",
        ...limitOf(turn.blocked),
        words,
      };
    }
    if (terminalReason === "process_exit" || said?.class === "process_exit") {
      return { kind: "cut", cause: "process-exit", words };
    }
    return {
      kind: "failed",
      class: failureClass(said?.class),
      words,
      ...(terminalReason === undefined ? {} : { reason: terminalReason }),
    };
  };

  // ── sessions ──

  const closeSession = (owner: SessionState, cause: SessionCloseCause, words?: string) => {
    if (owner.phase === "closed") return;
    const turn = owner.open;
    if (turn !== undefined) {
      if (owner.closeAsked !== undefined) {
        endTurn(turn, { kind: "cut", cause: "session-closed" }, "inferred-from-close");
      } else if (turn.stopAsked) {
        endTurn(turn, { kind: "interrupted" }, "stop-asked");
      } else if (cause === "process-exit") {
        endTurn(
          turn,
          {
            kind: "cut",
            cause: "process-exit",
            ...definedWords(turn.lastError?.words ?? words),
          },
          "inferred-from-crash",
        );
      } else {
        endTurn(
          turn,
          { kind: "cut", cause: "session-closed", ...definedWords(words) },
          "inferred-from-close",
        );
      }
    }
    for (const queued of turns.values()) {
      if (queued.session !== owner || queued.phase !== "queued") continue;
      queued.phase = "refused";
      emit(owner, {
        type: "send.refused",
        turn: queued.handle,
        words: "Its session closed before it began.",
        undelivered: "unknown",
      });
    }
    // A Stop that closed the session stopped what it ran: that work was stopped, not lost (Claude
    // reports its tasks stopped only after the turn's end, from a session already closed). A
    // resting helper had reported: it ends completed, whatever closed it.
    for (const work of owner.work.values()) {
      if (work.status !== undefined && !WORK_ENDED.has(work.status)) {
        work.status = workEndAtClose(work.status, cause === "stopped-turn");
        emitWork(owner, work);
      }
    }
    owner.phase = "closed";
    owner.open = undefined;
    emit(owner, { type: "session.closed", cause, ...definedWords(words) });
    // Nothing of a closed session is read again: its events are dropped from now on.
    for (const [handle, turn] of turns) if (turn.session === owner) turns.delete(handle);
    owner.items.clear();
    owner.work.clear();
    owner.requests.clear();
    requestsByKey.clear();
    owner.nativeTurns.clear();
    owner.pending.length = 0;
    owner.ended.length = 0;
  };

  // ── items ──

  const upsertItem = (item: ItemState, status: ItemStatus) => {
    item.status = status;
    emit(item.turn.session, {
      type: "item.upsert",
      turn: item.turn.handle,
      item: item.key,
      body: item.body,
      status,
      ...(item.response === undefined ? {} : { response: item.response }),
      ...(item.helper === undefined ? {} : { helper: item.helper }),
      ...(item.turn.phase === "ended" ? { afterEnd: true as const } : {}),
    });
  };

  const newItem = (turn: TurnState, body: ItemBody): ItemState => {
    if (body.kind !== "reasoning") closeSyntheticReasoning(turn);
    turn.itemCount += 1;
    return {
      key: `${turn.handle}.i${turn.itemCount}` as ItemKey,
      turn,
      body,
      status: "running",
      offsets: new Map(),
    };
  };

  const closeSyntheticReasoning = (turn: TurnState) => {
    const reasoning = turn.synthetic.get("reasoning");
    if (reasoning === undefined) return;
    turn.synthetic.delete("reasoning");
    if (reasoning.status === "running") upsertItem(reasoning, "completed");
  };

  /** The turn an event belongs to: its own, the open one, or the last one (late). */
  const turnOf = (owner: SessionState, event: SpiEvent): TurnState | undefined => {
    if (event.turnId !== undefined) {
      const turn = owner.nativeTurns.get(String(event.turnId));
      if (turn === undefined) drop("unknown-turn", event.type);
      return turn;
    }
    const turn = owner.open ?? owner.last;
    if (turn === undefined) drop("no-turn", event.type);
    return turn;
  };

  /** The work any of these native ids already names. */
  const knownWork = (owner: SessionState, nativeIds: ReadonlyArray<string | undefined>) => {
    for (const id of nativeIds) {
      const work = id === undefined ? undefined : owner.work.get(id);
      if (work !== undefined) return work;
    }
    return undefined;
  };

  /** The work these native ids name, made when none does; each id names it from then on. */
  const workFor = (owner: SessionState, nativeIds: ReadonlyArray<string | undefined>) => {
    let work = knownWork(owner, nativeIds);
    if (work === undefined) {
      owner.workCount += 1;
      work = { key: `${owner.key}.w${owner.workCount}` as WorkKey, origin: "unknown" };
    }
    for (const id of nativeIds) {
      if (id !== undefined) owner.work.set(id, work);
    }
    return work;
  };

  const emitWork = (owner: SessionState, work: WorkState) => {
    emit(owner, {
      type: "work.upsert",
      work: work.key,
      origin: work.origin,
      kind: work.kind ?? "other",
      status: work.status ?? "running",
      ...(work.title === undefined ? {} : { title: work.title }),
      ...(work.helper === undefined ? {} : { helper: work.helper }),
      ...(work.call === undefined ? {} : { call: work.call }),
      ...(work.native === undefined ? {} : { native: work.native }),
      ...(work.report === undefined ? {} : { report: work.report }),
    });
  };

  const onItemLifecycle = (
    owner: SessionState,
    event: Extract<
      ProviderRuntimeEvent,
      { type: "item.started" | "item.updated" | "item.completed" }
    > &
      SpiEvent,
  ) => {
    const payload = event.payload;
    if (payload.itemType === "user_message") return;
    const nativeId = event.itemId === undefined ? undefined : String(event.itemId);
    // Every id the call names its helper by: a helper Claude resumed is registered under the
    // resume's call but calls under the launch a process before it made, and only its task id
    // ties the two (Eli's ~180 calls went to helpers nobody started).
    const helperIds = [payload.agentId, payload.parentToolUseId];
    let item = nativeId === undefined ? undefined : owner.items.get(nativeId);
    if (item === undefined) {
      // A helper's own call goes on under the turn that started its helper, whatever turn is open
      // when it comes: it is that card's, never the next message's.
      const helper = knownWork(owner, helperIds);
      const helperTurn =
        helper === undefined || helper.origin === "unknown" ? undefined : turns.get(helper.origin);
      const turn = helperTurn ?? turnOf(owner, event);
      if (turn === undefined) return;
      item = newItem(turn, itemBody(event));
      if (nativeId !== undefined) owner.items.set(nativeId, item);
      if (handsWork(payload.data)) {
        const by = helperIds.some((id) => id !== undefined)
          ? workFor(owner, helperIds).key
          : undefined;
        emit(owner, {
          type: "work.handed",
          turn: turn.handle,
          ...(by === undefined ? {} : { helper: by }),
        });
      }
    } else {
      item.body = itemBody(event, item.body);
    }
    if (payload.responseId !== undefined && item.response === undefined) {
      item.response = responseKey(item.turn, payload.responseId);
    }
    if (item.helper === undefined && helperIds.some((id) => id !== undefined)) {
      item.helper = workFor(owner, helperIds).key;
    }
    upsertItem(item, itemStatus(event));
  };

  const responseKey = (turn: TurnState, nativeId: string): ResponseKey => {
    const known = turn.responses.get(nativeId);
    if (known !== undefined) return known;
    const key = `${turn.handle}.m${turn.responses.size + 1}` as ResponseKey;
    turn.responses.set(nativeId, key);
    return key;
  };

  const append = (owner: SessionState, event: SpiEvent, stream: AppendStream, delta: string) => {
    const nativeId = event.itemId === undefined ? undefined : String(event.itemId);
    let item = nativeId === undefined ? undefined : owner.items.get(nativeId);
    if (item === undefined) {
      const turn = turnOf(owner, event);
      if (turn === undefined) return;
      item = nativeId === undefined ? turn.synthetic.get(stream) : undefined;
      if (item === undefined) {
        item = newItem(turn, bodyForStream(stream));
        if (nativeId === undefined) turn.synthetic.set(stream, item);
        else owner.items.set(nativeId, item);
        upsertItem(item, "running");
      }
    }
    const at = item.offsets.get(stream) ?? 0;
    item.offsets.set(stream, at + delta.length);
    emit(owner, {
      type: "item.append",
      item: item.key,
      // A plan is written as the words of the message it is.
      stream: stream === "plan" ? "text" : stream,
      at,
      text: delta,
    });
  };

  /**
   * A plan the agent proposed is its message to the person, whole and where it came: the words it
   * closes with follow it. A driver may report one call twice, and an agent call its tool again
   * with the same plan: a turn says it once. A driver that streamed it (Codex) completes the
   * same item, whose finished text stands over what was streamed.
   */
  const sayPlan = (
    owner: SessionState,
    event: Extract<ProviderRuntimeEvent, { type: "turn.proposed.completed" }>,
  ) => {
    const native = event.itemId === undefined ? undefined : String(event.itemId);
    const streamed = native === undefined ? undefined : owner.items.get(native);
    if (streamed !== undefined && streamed.status !== "running") return;
    const turn = streamed?.turn ?? turnOf(owner, event);
    if (turn === undefined) return;
    const text = event.payload.planMarkdown.trim();
    const call = event.providerRefs?.providerItemId;
    const said = turn.plans.has(text) || (call !== undefined && turn.plans.has(call));
    if (text === "" || said) {
      if (streamed !== undefined) upsertItem(streamed, "withdrawn");
      return;
    }
    turn.plans.add(text);
    if (call !== undefined) turn.plans.add(call);
    const item = streamed ?? newItem(turn, { kind: "plan" });
    if (native !== undefined) owner.items.set(native, item);
    if (streamed === undefined) upsertItem(item, "running");
    emit(owner, { type: "item.append", item: item.key, stream: "text", at: 0, text });
    upsertItem(item, "completed");
  };

  // ── requests ──

  const forgetRequest = (request: RequestState) => {
    requestsByKey.delete(request.key);
    if (request.native !== undefined) request.session.requests.delete(request.native);
  };

  const closeRequest = (request: RequestState, how: RequestCloseHow) => {
    forgetRequest(request);
    emit(request.session, { type: "request.closed", request: request.key, how });
  };

  const openRequest = (
    owner: SessionState,
    event: SpiEvent,
    kind: NativeRequest["kind"],
    byMessage = false,
  ): RequestState => {
    owner.requestCount += 1;
    const asked =
      event.turnId === undefined ? undefined : owner.nativeTurns.get(String(event.turnId));
    // A helper asks under the turn that started it, whatever turn is open when it asks: by its
    // call (Claude's tool use, Codex's item), else by the helper its driver names.
    const callId = event.providerRefs?.providerItemId ?? event.itemId;
    const call = callId === undefined ? undefined : owner.items.get(String(callId));
    const payload = event.payload as {
      readonly agentId?: string;
      readonly parentToolUseId?: string;
    };
    const named = knownWork(owner, [payload.agentId, payload.parentToolUseId]);
    const helper = call?.helper ?? named?.key;
    const helperTurn =
      call?.helper !== undefined
        ? call.turn
        : named === undefined || named.origin === "unknown"
          ? undefined
          : turns.get(named.origin);
    // Work asks after its turn ended (a helper, a child thread under a turn of its own): the driver
    // still waits on the answer, so the person is asked on the last turn rather than never.
    const turn = helperTurn ?? asked ?? owner.open ?? owner.last;
    const byHelper = helper !== undefined || (turn !== undefined && turn.phase !== "open");
    const request: RequestState = {
      key: `${owner.key}.r${owner.requestCount}` as RequestKey,
      session: owner,
      ...(turn === undefined ? {} : { turn }),
      kind,
      ...(event.requestId === undefined ? {} : { native: String(event.requestId) }),
      ...(byHelper && !byMessage ? { byHelper: true as const } : {}),
    };
    if (!byMessage && request.native !== undefined) {
      owner.requests.set(request.native, request);
      requestsByKey.set(request.key, request);
    }
    return request;
  };

  // ── events ──

  const onEvent = (event: SpiEvent) => {
    if (String(event.threadId) !== options.threadId) {
      drop("other-thread", event.type);
      return;
    }
    const owner = session;
    if (owner === undefined || owner.phase === "closed") {
      drop("no-session", event.type);
      return;
    }

    switch (event.type) {
      case "turn.started": {
        const nativeId = event.turnId === undefined ? undefined : String(event.turnId);
        const bound = nativeId === undefined ? undefined : owner.nativeTurns.get(nativeId);
        if (bound !== undefined) {
          if (bound.phase === "queued" || bound.phase === "pending") openTurn(bound, "engine");
          return;
        }
        // A send taken late runs in the next turn, but claims only one no other pending send could
        // be: the driver's own start (Claude's), which no send opens, or one with nothing else
        // pending; a send's start can come before the driver's word on it (OpenCode).
        const late = owner.pending.find((each) => each.takenLate === true);
        const claimed = isSelfTurnStart(event)
          ? late
          : (owner.pending.find((each) => each.takenLate !== true) ?? late);
        const self = claimed === undefined;
        let turn: TurnState;
        if (claimed === undefined) {
          owner.selfCount += 1;
          turn = newTurn(`${owner.key}.self${owner.selfCount}` as TurnHandle, owner);
        } else {
          turn = claimed;
        }
        if (nativeId !== undefined) {
          turn.native = nativeId;
          owner.nativeTurns.set(nativeId, turn);
        }
        openTurn(turn, self ? "self" : "engine");
        return;
      }
      case "turn.completed": {
        const turn = terminalTurn(owner, event);
        if (turn === undefined) return;
        const payload = event.payload;
        const words =
          payload.errorMessage ?? turn.lastError?.words ?? payload.terminalReason ?? payload.state;
        let outcome: TurnOutcome;
        let source: TurnEndSource = "agent";
        if (owner.closeAsked !== undefined && payload.state !== "completed") {
          outcome = { kind: "cut", cause: "session-closed" };
          source = "inferred-from-close";
        } else if (payload.state === "completed") {
          const reason = completedReason(payload.terminalReason, payload.stopReason);
          outcome = { kind: "completed", ...(reason === undefined ? {} : { reason }) };
        } else if (payload.state === "interrupted" || payload.state === "cancelled") {
          outcome = { kind: "interrupted" };
          source = stopSource(turn);
        } else if (turn.stopAsked) {
          outcome = { kind: "interrupted" };
          source = stopSource(turn);
        } else {
          outcome = failureOutcome(turn, words, payload.terminalReason);
        }
        endTurn(turn, outcome, source, payload.totalCostUsd);
        if (outcome.kind === "interrupted") afterStop(turn);
        return;
      }
      case "turn.aborted": {
        const turn = terminalTurn(owner, event);
        if (turn === undefined) return;
        if (owner.closeAsked !== undefined) {
          endTurn(turn, { kind: "cut", cause: "session-closed" }, "inferred-from-close");
          return;
        }
        endTurn(turn, { kind: "interrupted" }, turn.stopAsked ? "stop-confirmed" : "agent");
        afterStop(turn);
        return;
      }
      case "session.started":
        owner.announced = true;
        return;
      case "session.state.changed":
        owner.announced = true;
        if (isCaughtUp(event)) emit(owner, { type: "agent.caught-up" });
        return;
      case "session.exited": {
        // Before this session's own process has announced itself, the exit is the thread's old one's.
        if (owner.phase === "opening" && !owner.announced) {
          drop("no-session", event.type);
          return;
        }
        const exitKind = event.payload.exitKind;
        const cause: SessionCloseCause =
          owner.closeAsked ??
          (owner.open?.stopAsked && caps.interrupt.closesSession
            ? "stopped-turn"
            : owner.sawProcessExit || exitKind !== "graceful"
              ? "process-exit"
              : "unknown");
        closeSession(owner, cause, event.payload.reason);
        return;
      }
      case "item.started":
      case "item.updated":
      case "item.completed":
        onItemLifecycle(owner, event);
        return;
      case "content.delta":
        append(owner, event, appendStream(event.payload.streamKind), event.payload.delta);
        return;
      case "tool.denied": {
        const nativeId = event.payload.toolUseId;
        let item = nativeId === undefined ? undefined : owner.items.get(nativeId);
        if (item === undefined) {
          const turn = turnOf(owner, event);
          if (turn === undefined) return;
          item = newItem(turn, { kind: "other", title: event.payload.toolName });
          if (nativeId !== undefined) owner.items.set(nativeId, item);
        }
        upsertItem(item, "declined");
        return;
      }
      case "task.started":
      case "task.progress":
      case "task.updated":
      case "task.completed": {
        const payload = event.payload;
        if ("handed" in payload && payload.handed === true) {
          emit(owner, {
            type: "work.handed",
            ...(owner.open === undefined ? {} : { turn: owner.open.handle }),
            ...(payload.agentId === undefined
              ? {}
              : { helper: workFor(owner, [payload.agentId]).key }),
          });
          return;
        }
        const nativeIds = [String(payload.taskId), payload.toolUseId];
        // A resumed session's report that work ended which it never saw run: a session before it
        // ran it (a resumed agent re-reports the task a restart killed), and the engine closed that
        // work with its session. It opens nothing. A fresh session's first word may be an end (a
        // child that failed before it began): that is its work.
        if (
          owner.from === "resume" &&
          knownWork(owner, nativeIds) === undefined &&
          WORK_ENDED.has(taskStatus(event, undefined))
        ) {
          drop("unknown-work", event.type);
          return;
        }
        const work = workFor(owner, nativeIds);
        work.native = String(payload.taskId);
        const facts = () =>
          JSON.stringify([
            work.kind,
            work.status,
            work.title,
            work.origin,
            work.helper,
            work.call,
            work.report,
          ]);
        const before = facts();
        // Whose it is: the helper whose own tool started it, as each report of it repeats
        // (Claude's `agentId`, Codex's `parentAgentId` of a nested helper). It is that helper's,
        // and goes on under the run its helper served (Milo's second stress run drew a helper's
        // sleep as the Mate's, and a nested helper among the Mate's own).
        const owning =
          payload.agentId ?? ("parentAgentId" in payload ? payload.parentAgentId : undefined);
        if (owning !== undefined && work.helper === undefined) {
          const helper = workFor(owner, [owning]);
          if (helper !== work) {
            work.helper = helper.key;
            if (helper.origin !== "unknown") work.origin = helper.origin;
          }
        }
        if (work.origin === "unknown" && event.turnId !== undefined) {
          const origin = owner.nativeTurns.get(String(event.turnId));
          if (origin !== undefined) work.origin = origin.handle;
        }
        // The call that started it, by the tool use the task names.
        if (work.call === undefined && payload.toolUseId !== undefined) {
          const started = owner.items.get(payload.toolUseId);
          if (started !== undefined) work.call = started.key;
        }
        // Its report is what it returned as it ended: words after it, from Claude re-waking it when
        // its own job ended, are not (Milo's stress run 4 read the re-wake's for its report).
        if (
          event.type === "task.completed" &&
          event.payload.summary !== undefined &&
          work.report === undefined
        ) {
          const line = reportLine(event.payload.summary);
          if (line !== undefined) work.report = line;
        }
        if (
          work.kind === undefined ||
          payload.agentKind !== undefined ||
          payload.taskType !== undefined
        ) {
          work.kind = workKind(payload.agentKind, payload.taskType, payload.agentId);
        }
        // Its progress says what it runs now, never what it is: a helper's row read its current
        // command instead of the task it was given (Milo's second stress run).
        if (event.type !== "task.progress" || work.title === undefined)
          work.title =
            ("description" in payload ? payload.description : undefined) ??
            payload.title ??
            work.title;
        work.status = taskStatus(event, work.status);
        // The agent's process died under the engine: the work its stop reports stopped was lost,
        // never stopped by anyone (Milo's J9 read a killed job as stopped by the person).
        if (
          work.status === "stopped" &&
          owner.sawProcessExit &&
          owner.closeAsked === undefined &&
          owner.open?.stopAsked !== true
        )
          work.status = "lost";
        if (facts() !== before) {
          emitWork(owner, work);
        }
        return;
      }
      case "request.opened": {
        const request = openRequest(owner, event, "approval");
        const payload = event.payload;
        emit(owner, {
          type: "request.opened",
          request: request.key,
          ...(request.turn === undefined ? {} : { turn: request.turn.handle }),
          ...(request.byHelper === undefined ? {} : { byHelper: true }),
          ask: {
            kind: "approval",
            requestType: payload.requestType,
            ...(payload.detail === undefined ? {} : { detail: payload.detail }),
            ...(payload.appName === undefined ? {} : { appName: payload.appName }),
            ...(payload.options === undefined ? {} : { options: payload.options }),
          },
        });
        return;
      }
      case "user-input.requested": {
        const request = openRequest(
          owner,
          event,
          "question",
          event.payload.responseMode === "message",
        );
        const questions = event.payload.questions;
        // Asked by message: the question is the agent message the driver opened as text.
        const asking =
          event.payload.responseMode === "message" && event.itemId !== undefined
            ? owner.items.get(String(event.itemId))
            : undefined;
        emit(owner, {
          type: "request.opened",
          request: request.key,
          ...(request.turn === undefined ? {} : { turn: request.turn.handle }),
          ...(request.byHelper === undefined ? {} : { byHelper: true }),
          ...(asking?.body.kind === "text" ? { item: asking.key } : {}),
          ask: {
            kind: "question",
            questions,
            freeText:
              caps.questions === "options-only"
                ? false
                : questions.some((question) => question.allowCustomAnswer === true)
                  ? true
                  : questions.length > 0 &&
                      questions.every((question) => question.allowCustomAnswer === false)
                    ? false
                    : "unknown",
            ...(event.payload.responseMode === "message" ? { dismissible: true as const } : {}),
          },
        });
        return;
      }
      case "request.resolved":
      case "user-input.resolved": {
        const request =
          event.requestId === undefined ? undefined : owner.requests.get(String(event.requestId));
        if (request === undefined) return;
        closeRequest(
          request,
          event.type === "user-input.resolved"
            ? event.payload.how
            : event.payload.decision === "cancel"
              ? "cancelled"
              : "answered",
        );
        return;
      }
      case "thread.token-usage.updated":
        emit(owner, { type: "usage.context", usage: event.payload.usage });
        return;
      case "account.rate-limits.updated": {
        const { blocked, refused } = event.payload;
        if (blocked === undefined && refused === undefined) return;
        const turn = owner.open;
        if (event.turnId !== undefined && turn?.native !== String(event.turnId)) return;
        if (turn !== undefined) turn.blocked = blocked;
        if (blocked === undefined && refused !== true) return;
        if (turn === undefined) {
          emit(owner, { type: "usage.limit", effect: "between-turns", ...limitOf(blocked) });
          return;
        }
        const window = blocked?.window ?? REFUSED_WINDOW;
        if (!caps.usageLimit.parksTurn || turn.parkedWindows.has(window)) return;
        turn.parkedWindows.add(window);
        emit(owner, {
          type: "usage.limit",
          effect: "parks-turn",
          turn: turn.handle,
          ...limitOf(blocked),
        });
        return;
      }
      case "thread.state.changed": {
        if (event.payload.state !== "compacted") return;
        emit(owner, {
          type: "context.compacted",
          ...(owner.open === undefined ? {} : { turn: owner.open.handle }),
          ...(event.payload.beforeTokens === undefined
            ? {}
            : { beforeTokens: event.payload.beforeTokens }),
          ...(event.payload.afterTokens === undefined
            ? {}
            : { afterTokens: event.payload.afterTokens }),
        });
        return;
      }
      case "turn.plan.updated": {
        const turn = turnOf(owner, event);
        if (turn === undefined || turn.phase !== "open") return;
        emit(owner, {
          type: "plan.updated",
          turn: turn.handle,
          steps: event.payload.plan,
          ...(event.payload.explanation ? { explanation: event.payload.explanation } : {}),
        });
        return;
      }
      case "turn.proposed.delta":
        append(owner, event, "plan", event.payload.delta);
        return;
      case "turn.proposed.completed":
        sayPlan(owner, event);
        return;
      case "runtime.error": {
        const errorClass = event.payload.class;
        if (errorClass === "process_exit") owner.sawProcessExit = true;
        const turn =
          event.turnId === undefined ? owner.open : owner.nativeTurns.get(String(event.turnId));
        if (turn !== undefined && turn.phase === "open") {
          turn.lastError = {
            ...(errorClass === undefined ? {} : { class: errorClass }),
            words: event.payload.message,
          };
        }
        emit(owner, {
          type: "notice",
          level: "error",
          words: event.payload.message,
          ...(errorClass === undefined ? {} : { class: errorClass }),
          ...(turn === undefined ? {} : { turn: turn.handle }),
        });
        return;
      }
      case "runtime.warning": {
        const turn =
          event.turnId === undefined ? owner.open : owner.nativeTurns.get(String(event.turnId));
        emit(owner, {
          type: "notice",
          level: "warning",
          words: event.payload.message,
          ...(event.payload.forPerson === true && turn !== undefined
            ? { turn: turn.handle, forPerson: true }
            : {}),
        });
        return;
      }
      case "message.taken": {
        const turn = turns.get(event.payload.messageId as TurnHandle);
        if (turn !== undefined) emit(owner, { type: "send.taken", turn: turn.handle });
        return;
      }
      case "message.refused": {
        const turn = turns.get(event.payload.messageId as TurnHandle);
        if (turn !== undefined) emit(owner, { type: "send.dropped", turn: turn.handle });
        return;
      }
      case "config.warning":
      case "deprecation.notice":
        emit(owner, { type: "notice", level: "warning", words: event.payload.summary });
        return;
      case "model.rerouted":
        emit(owner, {
          type: "notice",
          level: "warning",
          words: `${event.payload.fromModel} → ${event.payload.toModel}: ${event.payload.reason}`,
        });
        return;
      default:
        // session.configured, thread.started|metadata,
        // hook.*, tool.progress|summary, realtime, diff, files, auth, account,
        // mcp: the engine never derives a run's state from them.
        return;
    }
  };

  const terminalTurn = (owner: SessionState, event: SpiEvent): TurnState | undefined => {
    const turn =
      event.turnId === undefined ? owner.open : owner.nativeTurns.get(String(event.turnId));
    if (turn === undefined) {
      drop(event.turnId === undefined ? "no-turn" : "unknown-turn", event.type);
      return undefined;
    }
    // A queued turn whose end comes first opens on it, so every end has its opening.
    if (turn.phase === "queued") openTurn(turn, "engine");
    // Exactly once: a second end for an ended turn is dropped.
    return turn.phase === "open" ? turn : undefined;
  };

  // ── commands ──

  const onCommand = (command: EngineCommand) => {
    if (command.kind === "start") {
      if (session !== undefined && session.phase !== "closed") closeSession(session, "unknown");
      session = newSession(command.session, command.from);
      return;
    }
    const owner = session;
    if (owner === undefined) {
      drop("no-session", command.kind);
      return;
    }
    switch (command.kind) {
      case "started": {
        owner.phase = "open";
        if (command.resume !== undefined) owner.lastResume = JSON.stringify(command.resume);
        emit(owner, {
          type: "session.opened",
          resumed: owner.from === "resume",
          ...(command.resume === undefined
            ? {}
            : { resume: { driver: options.driver, data: command.resume } }),
        });
        return;
      }
      case "start-failed":
        closeSession(owner, "open-failed", command.words);
        return;
      case "send": {
        const turn = newTurn(command.turn, owner);
        owner.pending.push(turn);
        return;
      }
      case "sent": {
        const turn = turns.get(command.turn);
        if (turn === undefined) return;
        noteResume(turn.session, command.resume);
        if (turn.phase !== "pending") return;
        const bound = owner.nativeTurns.get(command.nativeTurn);
        if (bound !== undefined && bound !== turn) {
          // The driver took it into a running turn (Claude, OpenCode). One that ended before this
          // word came (Claude closed it as the message queued) runs it in the turn open now, else
          // in the next one the driver opens: never in a turn whose end was already told.
          const into = bound.phase === "ended" ? owner.open : bound;
          if (into === undefined) {
            turn.takenLate = true;
            return;
          }
          removePending(turn);
          turn.phase = "joined";
          turn.joinedInto = into.handle;
          turn.accepted = true;
          if (turn.stopAsked) into.stopAsked = true;
          emit(owner, {
            type: "send.accepted",
            turn: turn.handle,
            as: "steered",
            into: into.handle,
          });
          remember(turn);
          return;
        }
        turn.native = command.nativeTurn;
        owner.nativeTurns.set(command.nativeTurn, turn);
        if (owner.open !== undefined) {
          // The driver runs it after the open turn (Codex).
          removePending(turn);
          turn.phase = "queued";
          turn.accepted = true;
          emit(owner, {
            type: "send.accepted",
            turn: turn.handle,
            as: "queued",
            into: owner.open.handle,
          });
          return;
        }
        openTurn(turn, "engine");
        return;
      }
      case "send-failed": {
        const turn = turns.get(command.turn);
        if (turn === undefined) return;
        if (turn.phase === "pending" || turn.phase === "queued") {
          removePending(turn);
          turn.phase = "refused";
          emit(turn.session, {
            type: "send.refused",
            turn: turn.handle,
            words: command.words,
            undelivered: command.sessionGone
              ? caps.closedSendUndelivered
                ? true
                : "unknown"
              : true,
          });
          remember(turn);
          return;
        }
        if (turn.phase !== "open") return;
        if (command.sessionGone) {
          // Claude's prompt queue was shut after its turn opened (its stream had ended).
          endTurn(turn, { kind: "undelivered", words: command.words }, "inferred-from-crash");
          return;
        }
        endTurn(turn, failureOutcome(turn, command.words), "agent");
        return;
      }
      case "interrupt": {
        const turn = turns.get(command.turn);
        if (turn === undefined) return;
        const target = turn.phase === "joined" ? turns.get(turn.joinedInto!) : turn;
        if (target !== undefined) target.stopAsked = true;
        return;
      }
      case "respond":
        // The answer's close comes from the driver's resolved event.
        return;
      case "stop":
        owner.closeAsked = command.cause;
        return;
      case "stopped":
        closeSession(owner, owner.closeAsked ?? "unknown");
        return;
    }
  };

  return {
    step: (input) => {
      out = [];
      if (input.kind === "event") onEvent(input.event);
      else onCommand(input);
      return out;
    },
    dropped: () => dropped,
    nativeTurn: (handle) => {
      const turn = turns.get(handle);
      return turn?.phase === "joined" ? turns.get(turn.joinedInto!)?.native : turn?.native;
    },
    nativeWork: (key) => {
      for (const work of session?.work.values() ?? []) {
        if (work.key === key && !WORK_ENDED.has(work.status ?? "running")) return work.native;
      }
      return undefined;
    },
    itemOfNative: (nativeId) => session?.items.get(nativeId)?.key,
    retained: () => ({
      turns: turns.size,
      items: session?.items.size ?? 0,
      requests: requestsByKey.size,
      dropped: dropped.length,
    }),
    nativeRequest: (key) => {
      const request = requestsByKey.get(key);
      return request?.native !== undefined ? { id: request.native, kind: request.kind } : undefined;
    },
  };
}

// ── pure helpers ────────────────────────────────────────────────────

/**
 * The bridge's one read of `raw`: Claude marks a turn it opened by itself to
 * hand the model a background result, the Antigravity adapter marks the turn
 * of agy's own reply to a command that outlived its turn, and the OpenCode
 * adapter the turn of a run a finished job's result started. Nothing else
 * tells it from a send's turn.
 */
function isSelfTurnStart(event: SpiEvent): boolean {
  const method = event.raw?.method;
  return (
    method === "claude/synthetic-turn-start" ||
    method === "agy/self-turn-start" ||
    method === "opencode/self-turn-start"
  );
}

/**
 * Its other read: Claude says it is idle only once it has handed the model every background
 * result it held (one turn may take several), so nothing finished still waits for a turn; the
 * Antigravity adapter says so at the end of a turn its finished commands' results went into, and
 * the OpenCode adapter at the end of a turn that took results once none waits in OpenCode's inbox.
 */
function isCaughtUp(event: SpiEvent): boolean {
  const method = event.raw?.method;
  if (method === "agy/caught-up" || method === "opencode/caught-up") return true;
  const payload = event.raw?.payload as { readonly state?: unknown } | undefined;
  return event.raw?.method === "claude/system/session_state_changed" && payload?.state === "idle";
}

const definedWords = (words: string | undefined) => (words === undefined ? {} : { words });

function completedReason(
  terminalReason: string | undefined,
  stopReason: string | null | undefined,
): string | undefined {
  if (terminalReason !== undefined && terminalReason !== "completed") return terminalReason;
  return stopReason ?? terminalReason;
}

function failureClass(said: RuntimeErrorClass | undefined): FailureClass {
  switch (said) {
    case "provider_error":
      return "provider";
    case "transport_error":
      return "transport";
    case "permission_error":
      return "permission";
    case "validation_error":
      return "validation";
    default:
      return "unknown";
  }
}

function appendStream(kind: string): AppendStream {
  switch (kind) {
    case "assistant_text":
      return "text";
    case "reasoning_text":
    case "reasoning_summary_text":
      return "reasoning";
    case "command_output":
    case "file_change_output":
      return "output";
    case "plan_text":
      return "plan";
    default:
      return "other";
  }
}

function bodyForStream(stream: AppendStream): ItemBody {
  switch (stream) {
    case "text":
      return { kind: "text" };
    case "reasoning":
      return { kind: "reasoning" };
    case "plan":
      return { kind: "plan" };
    default:
      return { kind: "other" };
  }
}

/** Claude's and Codex's calls that give a helper words, or work again. */
const HANDS_WORK = new Set([
  "SendMessage",
  "sendInput",
  "sendMessage",
  "followupTask",
  "resumeAgent",
]);

const handsWork = (data: unknown): boolean => {
  const { toolName, item } = (data ?? {}) as {
    readonly toolName?: unknown;
    readonly item?: { readonly tool?: unknown; readonly type?: unknown };
  };
  const tool = toolName ?? (item?.type === "collabAgentToolCall" ? item.tool : undefined);
  return typeof tool === "string" && HANDS_WORK.has(tool);
};

function itemBody(
  event: Extract<
    ProviderRuntimeEvent,
    { type: "item.started" | "item.updated" | "item.completed" }
  > &
    SpiEvent,
  previous?: ItemBody,
): ItemBody {
  const payload = event.payload;
  const itemType = payload.itemType;
  if (isToolLifecycleItemType(itemType)) {
    const call = event.toolCall ?? applyToolCall(event).toolCall;
    // A driver names a call's presentation once it knows it; a later step that does not repeat
    // it keeps the one it gave.
    const presentation =
      payload.presentation ?? (previous?.kind === "tool" ? previous.presentation : undefined);
    const facts = callFacts(event, previous?.kind === "tool" ? previous.facts : undefined);
    return {
      kind: "tool",
      toolKind: itemType,
      ...(call === undefined ? {} : { call }),
      ...(payload.title === undefined ? {} : { title: payload.title }),
      ...(presentation === undefined ? {} : { presentation }),
      ...(Object.keys(facts).length === 0 ? {} : { facts }),
    };
  }
  switch (itemType) {
    case "assistant_message":
      return { kind: "text" };
    case "reasoning":
      return { kind: "reasoning" };
    case "plan":
      return { kind: "plan" };
    case "error":
      return { kind: "error", words: payload.detail ?? payload.title ?? "unknown" };
    default:
      return { kind: "other", ...(payload.title === undefined ? {} : { title: payload.title }) };
  }
}

/** The window a refusal names when the driver says only that the turn is refused. */
const REFUSED_WINDOW = "usage";

const limitOf = (blocked: ProviderUsageLimitBlock | undefined) => ({
  resetsAt: blocked?.resetsAt ?? "unknown",
  ...(blocked === undefined || blocked.window === REFUSED_WINDOW ? {} : { window: blocked.window }),
});

function itemStatus(
  event: Extract<
    ProviderRuntimeEvent,
    { type: "item.started" | "item.updated" | "item.completed" }
  >,
): ItemStatus {
  const payload = event.payload;
  if (payload.unreturned === true) return "unreturned";
  if (payload.status === "failed") return "failed";
  if (payload.status === "declined") return "declined";
  if (payload.status === "stopped") return "stopped";
  if (payload.status === "withdrawn") return "withdrawn";
  if (event.type === "item.completed") return "completed";
  return payload.status === "completed" ? "completed" : "running";
}

/** What a report says first, in a line a row can hold: "… failed with exit code 3". */
const REPORT_LINE = 280;
function reportLine(summary: string): string | undefined {
  const first = summary.trim().split("\n")[0]?.trim() ?? "";
  if (first === "") return undefined;
  return first.length <= REPORT_LINE ? first : `${first.slice(0, REPORT_LINE - 1)}…`;
}

function workKind(
  stamped: "agent" | "background" | undefined,
  taskType: string | undefined,
  agentId: string | undefined,
): WorkKind {
  const kind = stamped ?? classifyTaskAgentKind({ taskType, agentId });
  if (kind === "agent") return "helper";
  if (taskType === "monitor" || taskType === "monitor_mcp") return "monitor";
  if (taskType === "local_bash" || taskType === "shell") return "shell";
  return "other";
}

function taskStatus(
  event: Extract<
    ProviderRuntimeEvent,
    { type: "task.started" | "task.progress" | "task.updated" | "task.completed" }
  >,
  current: WorkStatus | undefined,
): WorkStatus {
  switch (event.type) {
    case "task.started":
      return "running";
    case "task.completed":
      return event.payload.status;
    default:
      return event.payload.status === undefined
        ? (current ?? "running")
        : fromTaskStatus(event.payload.status);
  }
}

function fromTaskStatus(status: RuntimeTaskStatus): WorkStatus {
  switch (status) {
    case "pending":
    case "running":
      return "running";
    case "waiting":
      return "waiting";
    case "idle":
      return "idle";
    case "completed":
      return "completed";
    case "failed":
      return "failed";
    case "cancelled":
    case "interrupted":
      return "stopped";
  }
}
