/**
 * The provider's signals, each routed to its own turn's run, and how a turn's end becomes a run's end.
 *
 * @module engine/domain/decide.signals
 */
import {
  type CallRecord,
  itemId as deriveItemId,
  requestId as deriveRequestId,
  wakeId as deriveWakeId,
  type ItemActor,
  type ItemBody,
  type ItemId,
  type RunEnd,
  type RunEndDetail,
  type RunId,
  type SessionId,
  type TurnHandle,
  WORK_ENDED,
} from "@t3tools/contracts";

import { nearCompactionPoint } from "@t3tools/shared/contextCompaction";
import type { ProviderSignal, TurnOutcome } from "./command.ts";
import {
  activeRun,
  closedByKey,
  contentDigest,
  crewCarriesOn,
  isRecordKeptAsk,
  runOfTurn,
  type KeptClose,
  type OpenItem,
  type RunRecord,
  helperStillCalls,
} from "./state.ts";
import { ENGINE, Rejected, type StepBuilder, isLive } from "./decide.step.ts";
import {
  BY_THE_PERSON,
  closeHelperCalls,
  LOST_HOW,
  noteLostWork,
  personStopped,
} from "./decide.lostWork.ts";
import { turnDueWakeId, expectAgentTurn, closeSession, sessionClosed } from "./decide.sessions.ts";
import { asleep, asleepEnd } from "./decide.asleep.ts";
import { queueRun, runOfSteer, settleLateSteers, unreadSteer } from "./decide.queue.ts";
import {
  WATCHDOG_SILENCE_MS,
  CONTINUE_TEXT,
  type EndFacts,
  admitNext,
  isAutoCompaction,
  takeUpCompaction,
  dispatch,
  redispatch,
  endRun,
  settledBody,
  markWaiting,
  markResponsive,
  markStarted,
  updatePerson,
} from "./decide.runs.ts";
import { cardsAnswered } from "./decide.cards.ts";
import { resultsTaken } from "./decide.drew.ts";
import { agentSchedule } from "./decide.wakes.ts";
import { resetTime, limited, limitBeside } from "./decide.usage.ts";
import {
  sameOriginAddress,
  settleOrigins,
  settleGithubSends,
  settleMirrors,
  settleValue,
  settleStarts,
  vaultAskOpen,
  secretAskOpen,
  vaultPlace,
} from "./decide.asks.ts";
import { closeDriverRequest, lapseParked } from "./decide.questions.ts";
import { sendsAgain } from "./decide.effects.ts";
import {
  fileTurn,
  selfJoins,
  filedBeside,
  steerOpened,
  waitingMessage,
  joinOwnTurn,
  selfStarted,
} from "./decide.ownTurns.ts";

/** How a run reads when its own agent interrupted the turn, no Stop asked. */
export const AGENT_STOPPED_ITSELF = "The agent stopped the turn itself.";

/** How a run cut off reads when nothing more was said about why: a person reads it in the chat. */
const CUT_WORDS: Record<Extract<TurnOutcome, { kind: "cut" }>["cause"], string> = {
  "process-exit": "The agent's process exited.",
  "session-closed": "The agent's session closed before the turn ended.",
};

/**
 * What a driver's terminal reason says of a run's end: the context outgrew what the model takes,
 * or the provider broke the turn off. Any other reason is the agent's own end.
 */
const END_DETAILS: Readonly<Record<string, RunEndDetail>> = {
  prompt_too_long: "overflow",
  rapid_refill_breaker: "overflow",
  // An ACP agent's turn that ran out of tokens.
  max_tokens: "overflow",
  api_error: "provider-error",
  model_error: "provider-error",
  turn_setup_failed: "provider-error",
};

export const signals = (
  b: StepBuilder,
  sessionId: SessionId,
  batch: ReadonlyArray<ProviderSignal>,
): void => {
  if (b.state.session === null || b.state.session.id !== sessionId) {
    throw new Rejected("stale-session");
  }
  for (const signal of batch) {
    if (b.state.session?.id !== sessionId) break;
    signalOne(b, sessionId, signal);
  }
  // The work the bridge said its closing session lost, told in one note.
  noteLostWork(b);
};

/**
 * A boundary from a live run: one while it is still sending means its turn started, unless it came
 * from a turn filed under the run beside its own.
 */
const awaken = (b: StepBuilder, run: RunRecord, turn: TurnHandle | undefined): RunRecord => {
  if (run.state === "sending" && !filedBeside(run, turn)) markStarted(b, run, null);
  const live = b.run(run.id);
  if (live.unresponsiveSince !== null) markResponsive(b, live);
  return b.run(run.id);
};

/** The run a turn-scoped signal belongs to; a turn the engine does not know has none. */
const routed = (b: StepBuilder, turn: TurnHandle | undefined): RunRecord | undefined => {
  if (turn === undefined) {
    const active = activeRun(b.state);
    return active !== undefined && isLive(active) ? active : undefined;
  }
  return runOfTurn(b.state, turn);
};

/**
 * The Mate's own work that finished between its agent's turns (a helper's reports to its helper)
 * waits for a turn the agent opens itself, on an agent that opens its own; one that finished in a
 * turn was folded into it, as is one that finished while a message was on its way: the driver
 * hands it to the turn that message runs in. That run takes on nothing of what the work's run was
 * about: a run is admitted only once the one before it ended, so the work's run ended before the
 * message was sent, and a result arriving in an unrelated turn (a watcher's, days later) says
 * nothing of what that turn is for.
 */
const reportIfDue = (
  b: StepBuilder,
  runId: RunId | null,
  by: ItemActor,
  status: string,
  signal: Extract<ProviderSignal, { kind: "work-upserted" }>,
): void => {
  if (runId === null || by.kind !== "mate") return;
  if (status !== "completed" && status !== "failed") return;
  const active = activeRun(b.state);
  const between = signal.betweenTurns === true && active?.state !== "sending";
  if (!between || b.state.session?.capabilities.selfTurns !== true) return;
  b.emit({ _tag: "ReportDue", runId });
};

const signalOne = (b: StepBuilder, sessionId: SessionId, signal: ProviderSignal): void => {
  switch (signal.kind) {
    case "interrupt-failed": {
      const run = activeRun(b.state);
      if (run?.stopAsked && run.sessionId === sessionId && run.turn === signal.turn)
        closeSession(b, "stop");
      return;
    }
    case "turn-started": {
      const run = runOfTurn(b.state, signal.turn);
      if (run !== undefined) {
        if (run.state === "sending") markStarted(b, run, signal.providerTurnId, signal.turn);
        return;
      }
      // A steer that met no running turn (its run's turn ended first) opened one of its own: the
      // engine runs it as the agent's own turn on that run's behalf.
      const steered = steerOpened(b, signal.turn);
      if (signal.origin !== "self" && steered === undefined) return;
      settleLateSteers(b, "own-turn");
      const active = activeRun(b.state);
      if (active?.state === "sending") {
        return fileTurn(b, active, signal.turn, signal.providerTurnId, steered, signal.wokenBy);
      }
      // No turn of its own while a run is running or waiting: Claude and Antigravity open one only
      // when no turn of theirs is open, and the end of that turn ended the run first.
      if (active !== undefined && active.state !== "admitted") return;
      // A person's message waiting for its turn goes into this one, never after it.
      const waiting = steered === undefined ? waitingMessage(b) : undefined;
      if (waiting !== undefined) {
        return joinOwnTurn(b, waiting, signal.turn, signal.providerTurnId, signal.wokenBy);
      }
      const joined = selfJoins(b, steered);
      // Nobody to act for (no run before it): the turn is not the engine's to record as a run.
      if (joined === undefined) return;
      // A run still being prepared has sent nothing: it goes back to the head of the queue and
      // is sent when the agent's own turn ends.
      if (active?.state === "admitted") {
        if (isAutoCompaction(active)) {
          // The new turn can change the context. Its end decides afresh whether to compact.
          endRun(b, active, { kind: "stopped", by: ENGINE }, "inferred-from-effect");
        } else {
          b.emit({
            _tag: "RunRequeued",
            runId: active.id,
            reason: "the agent started a turn of its own",
          });
        }
      }
      return selfStarted(b, signal.turn, signal.providerTurnId, joined, signal.wokenBy, steered);
    }
    case "activity": {
      const run = routed(b, signal.turn);
      if (run === undefined || !isLive(run)) return;
      const quiet = b.now - (run.lastActivityAt ?? 0) >= WATCHDOG_SILENCE_MS / 2;
      if (run.unresponsiveSince !== null || quiet) {
        if (run.state === "sending" && !filedBeside(run, signal.turn)) markStarted(b, run, null);
        markResponsive(b, b.run(run.id));
      }
      return;
    }
    case "item-opened":
    case "item-closed":
    case "item-updated": {
      // Idempotent by content: a signal delivered again (a new batch, the same turn, key and body)
      // changes nothing; an item closed before only ever changes in place.
      const closed = closedByKey(b.state, signal.key);
      if (closed !== undefined) {
        // Never back to open: only a closing signal, or one after its turn's end, can change it.
        if (signal.kind === "item-closed" || signal.afterEnd === true) {
          updateClosed(b, closed, signal.body, {
            detail: signal.detail,
            record: signal.kind === "item-closed" ? signal.record : undefined,
          });
        }
        return;
      }
      const open = Object.values(b.state.items).find((item) => item.key === signal.key);
      const owner = routed(b, signal.turn);
      if (owner === undefined || (owner.state !== "ended" && !isLive(owner))) return;
      const same = open !== undefined && contentDigest(open.body) === contentDigest(signal.body);
      if (signal.kind !== "item-closed" && same) {
        // Past its inline budget an open message's kept start stops changing while its whole grows:
        // the whole is still written, with no event.
        if (signal.kind === "item-updated" && isLive(owner) && signal.detail !== undefined) {
          b.details.push({ itemId: open.id, body: signal.detail });
        }
        return;
      }
      if (signal.kind === "item-updated" && (open === undefined || !isLive(owner))) return;
      const run = isLive(owner) ? awaken(b, owner, signal.turn) : owner;
      const by: ItemActor = open?.by ??
        (signal.kind === "item-updated" ? undefined : signal.by) ?? { kind: "mate" };
      const primary =
        signal.body.kind === "note"
          ? {
              primary:
                signal.turn === run.turn &&
                signal.afterEnd !== true &&
                !(signal.kind === "item-closed" && signal.synthetic === true),
            }
          : {};
      let id = open?.id;
      if (id === undefined) {
        takeUpCompaction(b, run, by, signal.body);
        id = deriveItemId(run.id, run.nextItemOrdinal);
        b.emit({
          _tag: "ItemOpened",
          runId: run.id,
          itemId: id,
          key: signal.key,
          ...primary,
          by,
          body: signal.body,
        });
      } else if (!same && signal.kind !== "item-closed") {
        b.emit({
          _tag: "ItemUpdated",
          runId: open!.runId,
          itemId: id,
          ...primary,
          body: signal.body,
        });
      }
      // What arrives after its run's end is filed closed, but for a call its helper still runs.
      if (
        signal.kind === "item-closed" ||
        (run.state === "ended" && !helperStillCalls(b.state, { by, body: signal.body }))
      ) {
        const body = stoppedCall(signal.body, run);
        b.emit({
          _tag: "ItemClosed",
          runId: run.id,
          itemId: id,
          ...primary,
          body: run.end === null ? body : settledBody(body, run.end),
        });
      }
      if (signal.detail !== undefined) {
        b.details.push({ itemId: id, body: signal.detail });
      }
      if (signal.kind === "item-closed" && signal.record !== undefined) {
        b.data.push({ itemId: id, data: signal.record });
      }
      if (
        signal.kind === "item-closed" &&
        signal.data !== undefined &&
        signal.body.kind === "call" &&
        signal.body.state === "done" &&
        signal.by?.kind !== "helper"
      )
        agentSchedule(b, run, signal.data);
      if (
        signal.kind === "item-closed" &&
        signal.body.kind === "note" &&
        signal.by?.kind !== "helper"
      )
        cardsAnswered(b, b.run(run.id), signal.detail ?? signal.body.text);
      return;
    }
    case "request-opened": {
      // A request is asked once: one delivered again, open or answered, is the same request.
      if (b.state.askedKeys[signal.key] !== undefined) return;
      // A repeat of a value's request while its card is open is the one question: the person may
      // already be typing it there (a Mate asked twice for one secret, 2026-10-28).
      if (
        signal.repeat === true &&
        signal.ask.kind === "vault" &&
        vaultAskOpen(b.state, signal.ask)
      )
        return;
      if (signal.ask.kind === "secret" && secretAskOpen(b.state, signal.ask)) return;
      const owner = routed(b, signal.turn);
      if (owner === undefined) return;
      const run = isLive(owner) ? awaken(b, owner, signal.turn) : owner;
      const id = deriveRequestId(run.id, run.nextRequestOrdinal);
      // A value asked anew is a request of its own: its card replaces the earlier one, whose
      // decline zcp no longer takes.
      if (signal.ask.kind === "vault") settleValue(b, signal.ask);
      // An origin asked again for the same repository is the one question: the earlier ask
      // needs the person no more.
      if (signal.ask.kind === "origin") {
        const { url, repo } = signal.ask;
        settleOrigins(b, (asked) => asked.repo === repo && sameOriginAddress(asked.url, url));
      }
      // A repository asked again to be connected to GitHub is the one question: the new ask
      // replaces the earlier one.
      if (signal.ask.kind === "mirror") settleMirrors(b, signal.ask.repo);
      // A change asked again to be sent to GitHub from the same repository is the one question:
      // the newer ask, at the change's head now, replaces the earlier one.
      if (signal.ask.kind === "github-send")
        settleGithubSends(b, signal.ask.repo, signal.ask.change);
      // A start asked again for the same branch is the one question: the newer ask, on the work
      // as it stands now, replaces the earlier one (Pipa kept two open, 2026-12-20).
      if (signal.ask.kind === "start") settleStarts(b, { asked: signal.ask.start });
      const live = isLive(run);
      const byMessage = isRecordKeptAsk(signal.ask);
      // A helper's ask outlives the turn that started its helper: the driver waits on it while
      // the session that asked lives (Milo's final engine run, seg E: helpers hung unasked). So
      // does an ask from the agent's own turn filed beside another run's: its run may have ended
      // while the turn, and the driver's wait on the answer, go on.
      const byHelper =
        (signal.byHelper === true || filedBeside(run, signal.turn)) &&
        !byMessage &&
        b.state.session?.id === sessionId;
      // The turn the ask parks: its own call waits on the answer (a helper's waits on its own).
      const parks = byMessage || signal.byHelper === true ? null : (signal.turn ?? run.turn);
      b.emit({
        _tag: "RequestOpened",
        runId: run.id,
        requestId: id,
        key: signal.key,
        ask: signal.ask,
        answerable: (live || byMessage || byHelper) && (signal.answerable ?? true),
        principal: run.principal,
        ...(byHelper ? { byHelper: true as const } : {}),
        ...(parks === null ? {} : { parks }),
      });
      // The agent's message that asked it: the request takes its place in the record.
      const asker =
        signal.item === undefined
          ? undefined
          : Object.values(b.state.items).find((item) => item.key === signal.item);
      if (asker !== undefined) {
        b.emit({
          _tag: "ItemClosed",
          runId: asker.runId,
          itemId: asker.id,
          body: { kind: "request", requestId: id },
        });
      }
      if (byMessage || (byHelper && !live)) return;
      if (!live) {
        // Its turn already ended: nothing can take the answer.
        b.emit({ _tag: "RequestClosed", runId: run.id, requestId: id, state: "lapsed" });
        return;
      }
      // A run still sending (the ask came from a turn filed beside its own) waits on nothing yet.
      if (b.run(run.id).state === "running") markWaiting(b, b.run(run.id), id);
      return;
    }
    case "request-closed":
      return closeDriverRequest(b, signal);
    case "vault-stored": {
      // The agent stored a value it asked the person for (given in the chat, say): the ask is
      // answered saved and the person has nothing left to give. The agent knows already: no word
      // reaches it.
      for (const request of Object.values(b.state.requests)) {
        const vault = request.vault;
        if (vault === undefined || !signal.keys.includes(vault.key)) continue;
        const { scope } = vault;
        const sameVault =
          scope.kind === "shared"
            ? signal.scope.kind === "shared"
            : signal.scope.kind === "service" && signal.scope.hostname === scope.hostname;
        if (!sameVault) continue;
        b.emit({
          _tag: "RequestAnswered",
          runId: request.runId,
          requestId: request.id,
          by: b.envelope.principal,
          ended: { how: "given" },
          summary: `Saved to ${vaultPlace(vault)}`,
        });
      }
      return;
    }
    case "vault-withdrawn": {
      // The person said no in the chat, so their card has nothing left to ask. The agent knows
      // already: no word reaches it.
      settleValue(b, signal);
      return;
    }
    case "origin-settled": {
      // zcp found the asked address already an origin in HQ for the repository that call asked
      // about, or the agent withdrew the ask of one repository, or of every repository asked
      // about the address. The agent knows already: no word reaches it.
      const { url, repo } = signal;
      settleOrigins(
        b,
        (asked) => sameOriginAddress(asked.url, url) && (repo === undefined || asked.repo === repo),
      );
      return;
    }
    case "mirror-settled": {
      // zcp found the repository already on GitHub in HQ, or the agent withdrew its ask. The
      // agent knows already: no word reaches it.
      settleMirrors(b, signal.repo);
      return;
    }
    case "github-send-withdrawn": {
      // The agent took its send back. It knows already: no word reaches it.
      settleGithubSends(b, signal.repo, signal.change);
      return;
    }
    case "turn-ended": {
      lapseParked(b, signal.turn);
      const run = runOfTurn(b.state, signal.turn);
      if (run === undefined || !isLive(run)) return;
      // A turn filed under a run beside its own is not the run's: the run ends with its own.
      if (filedBeside(run, signal.turn)) return;
      if (signal.outcome.kind === "undelivered" && sendsAgain(b, run, signal.outcome.words)) return;
      // A Stop can end a pending send before the agent takes it.
      if (
        run.state === "sending" &&
        (run.stopAsked === null || signal.outcome.kind === "completed")
      )
        markStarted(b, run, null, signal.turn);
      const live = b.run(run.id);
      const end = turnEnd(live, signal.outcome, refusedBy(b, live), asleep(b.state, live));
      if (
        signal.outcome.kind === "completed" &&
        signal.outcome.reason === "no_reply" &&
        live.trigger.kind !== "wake"
      ) {
        b.recordClosedItem(
          {
            kind: "note",
            text: "The agent finished without a reply.",
            streaming: false,
            answer: false,
          },
          live.id,
        );
      }
      endRun(b, live, end, signal.source, undefined, endFacts(signal));
      if (end.kind === "usage-limit") limited(b, live, end.resetsAt);
      if (
        b.state.session?.driver === "claudeAgent" &&
        !live.maintenance &&
        live.stopAsked === null &&
        // A crewmate's conversation is its crew's to compact and rotate.
        !crewCarriesOn(b.state) &&
        signal.context != null &&
        nearCompactionPoint(signal.context)
      ) {
        const compact = queueRun(b, {
          trigger: () => ({ kind: "wake", cause: "compaction", wakeId: null }),
          joins: live.id,
          principal: live.principal,
          maintenance: true,
          text: "/compact",
        });
        // A message already waiting must follow the compaction too.
        b.emit({ _tag: "RunRequeued", runId: compact, reason: "compact before the next ask" });
      }
      admitNext(b);
      return;
    }
    case "work-upserted": {
      // Work a person's Stop ended (its session's close cut it, or the driver stopped it as the
      // session went) was stopped by the person, not lost.
      const byPerson =
        (signal.status === "lost" || signal.status === "stopped") && personStopped(b.state);
      // The call that started it, by its key: still open, or closed in a run the state keeps.
      const call =
        signal.call === undefined
          ? undefined
          : (closedByKey(b.state, signal.call)?.item.itemId ??
            Object.values(b.state.items).find((item) => item.key === signal.call)?.id);
      const ends = WORK_ENDED.has(signal.status);
      const open = Object.values(b.state.items).find((item) => item.key === signal.work);
      // The driver's to offer as the work begins; a Stop of it alone that failed takes it back.
      const stoppable =
        !ends &&
        (open?.body.kind === "work"
          ? open.body.stoppable === true
          : b.state.session?.capabilities.stopsWork === true);
      // A resting helper (Codex's) finished its turn: that moment is its end until it works again,
      // and stays its end when its session closes.
      const restedAt = open?.body.kind === "work" ? open.body.endedAt : undefined;
      const body: ItemBody = {
        kind: "work",
        work: signal.work,
        workKind: signal.workKind,
        status: byPerson ? "stopped" : signal.status,
        title: signal.title ?? null,
        ...(call === undefined ? {} : { call }),
        ...(signal.native === undefined ? {} : { native: signal.native }),
        ...(signal.report === undefined ? {} : { report: signal.report }),
        ...(stoppable ? { stoppable } : {}),
        ...(signal.status === "idle" ? { endedAt: restedAt ?? b.now } : {}),
      };
      const closed = closedByKey(b.state, signal.work);
      // A word on work that already ended keeps the time it ended.
      if (closed !== undefined)
        return updateClosed(
          b,
          closed,
          body.kind === "work" && closed.item.endedAt !== undefined
            ? { ...body, endedAt: closed.item.endedAt }
            : body,
        );
      if (open !== undefined) {
        if (ends) {
          b.emit({
            _tag: "ItemClosed",
            runId: open.runId,
            itemId: open.id,
            body: { ...body, endedAt: restedAt ?? b.now },
          });
          closeHelperCalls(b, body.status === "stopped" ? "stopped" : "unreturned", signal.work);
          reportIfDue(b, open.runId, open.by, body.status, signal);
          expectAgentTurn(b);
          // The bridge's word that the work's session is closing: asked, for the reason asked;
          // else it died.
          if (byPerson || body.status === "lost") {
            b.lost.push({
              title: body.title,
              runId: open.runId,
              how: byPerson ? BY_THE_PERSON : LOST_HOW[b.state.closing?.reason ?? "exited"],
            });
          }
          // A run held for a setting the live work stood against goes now.
          return redispatch(b);
        } else if (contentDigest(open.body) !== contentDigest(body)) {
          b.emit({ _tag: "ItemUpdated", runId: open.runId, itemId: open.id, body });
          // A helper that rests holds nothing any more, as one that ended.
          if (signal.status === "idle") redispatch(b);
        }
        return;
      }
      // Under the run whose turn started it; a driver that cannot say files it under the latest.
      const owner =
        signal.origin === "unknown"
          ? b.state.latestRunId === null
            ? undefined
            : b.state.runs[b.state.latestRunId]
          : runOfTurn(b.state, signal.origin);
      if (owner === undefined || owner.state === "queued" || owner.state === "admitted") return;
      const id = deriveItemId(owner.id, owner.nextItemOrdinal);
      const by: OpenItem["by"] =
        signal.helper === undefined
          ? { kind: "mate" }
          : { kind: "helper", helperId: signal.helper };
      takeUpCompaction(b, owner, by, body);
      b.emit({
        _tag: "ItemOpened",
        runId: owner.id,
        itemId: id,
        key: signal.work,
        // A helper's own work is the helper's, as its calls are.
        by,
        body,
      });
      if (ends) {
        b.emit({
          _tag: "ItemClosed",
          runId: owner.id,
          itemId: id,
          body: { ...body, endedAt: b.now },
        });
        reportIfDue(b, owner.id, by, body.status, signal);
        expectAgentTurn(b);
      }
      return;
    }
    case "message-taken": {
      // When the agent's model took a message steered into its turn: the person reads it there.
      const item = b.state.items[signal.turn as string as ItemId];
      if (item === undefined || item.runId === null || item.body.kind !== "person") return;
      if (item.body.delivery.state !== "steered" || item.body.delivery.takenAt !== undefined)
        return;
      // If the agent takes the message after its turn ends, the message waits for the next turn.
      const body = { ...item.body, delivery: { ...item.body.delivery, takenAt: b.now } };
      b.emit({ _tag: "ItemUpdated", runId: item.runId, itemId: item.id, body });
      return;
    }
    case "message-dropped": {
      const id = signal.turn as string as ItemId;
      const item = b.state.items[id];
      if (item === undefined) {
        const own = runOfSteer(b.state, id);
        if (own !== undefined && own.stopAsked === null) updatePerson(b, own, "refused", NOT_TAKEN);
        return;
      }
      if (!unreadSteer(item)) return;
      const run = b.state.runs[item.runId];
      // A Stop's own cancel: the message it leaves is the person's to take back.
      if (run !== undefined && run.stopAsked !== null) return;
      const said = { state: "refused" as const, at: b.now, why: NOT_TAKEN };
      const body = { ...item.body, delivery: said };
      b.emit({ _tag: "ItemUpdated", runId: item.runId, itemId: item.id, body });
      if (run === undefined || run.state === "ended")
        b.emit({ _tag: "ItemClosed", runId: item.runId, itemId: item.id, body });
      return;
    }
    // Only whose work a helper does moves with it (`TurnsAsked`).
    case "work-handed":
      return;
    case "agent-caught-up": {
      // One turn may take several results (Claude folds what finished into the turn that runs,
      // and hands a batch over at once): its word that nothing waits ends every one still due.
      const due = b.state.wakes[turnDueWakeId(b)];
      resultsTaken(b);
      if (b.state.reportsDue.length === 0 && due === undefined) return;
      b.emit({ _tag: "ReportsTaken", reason: "the agent took every finished result" });
      if (due !== undefined)
        b.emit({ _tag: "WakeCancelled", wakeId: due.id, reason: "the agent took every result" });
      return;
    }
    case "usage-reset-known": {
      // A limit whose reset was unknown: its probe gives way to a resume at the known time.
      const probe = Object.values(b.state.wakes).find((wake) => wake.kind === "usage-probe");
      if (b.state.pausedUntil !== "unknown" || probe === undefined) return;
      b.emit({ _tag: "WakeCancelled", wakeId: probe.id, reason: "the reset is known" });
      b.emit({
        _tag: "WakeArmed",
        wakeId: deriveWakeId(b.state.conversationId, "usage-resume", probe.joins ?? "limit"),
        kind: "usage-resume",
        dueAt: signal.resetsAt,
        cron: null,
        principal: probe.principal,
        joins: probe.joins,
        text: CONTINUE_TEXT,
      });
      admitNext(b);
      return;
    }
    case "usage-limit": {
      const run = routed(b, signal.turn);
      // A limit met between turns says nothing of a message still on its way: its turn says.
      if (signal.turn === undefined && run?.state === "sending") return;
      if (run !== undefined && filedBeside(run, signal.turn)) {
        return limitBeside(b, signal.parks === true);
      }
      if (run !== undefined && isLive(run)) {
        if (run.stopAsked !== null) {
          endRun(b, run, { kind: "stopped", by: run.stopAsked.by }, "agent");
        } else {
          endRun(
            b,
            run,
            limitEnd(signal.resetsAt, refusedBy(b, run), signal.window),
            "agent",
            undefined,
            signal.credentialFingerprint
              ? { credentialFingerprint: signal.credentialFingerprint }
              : {},
          );
          limited(b, run, signal.resetsAt);
        }
        // A parked turn (Claude) sits in its session until the reset: close it; the resume
        // reopens the session with its resume cursor and sends explicitly.
        if (signal.parks === true && b.state.session?.id === run.sessionId) {
          closeSession(b, "usage-limit");
        }
      }
      admitNext(b);
      return;
    }
    case "session-exited": {
      const run = activeRun(b.state);
      if (run !== undefined && isLive(run) && run.sessionId === sessionId) {
        // A message still on its way: its send says whether it reached the agent, and the run goes
        // on from that word: once more on a new session, or ended.
        if (run.state === "sending" && run.stopAsked === null) {
          return sessionClosed(b, sessionId, "exited");
        }
        if (run.stopAsked !== null) {
          endRun(b, run, { kind: "stopped", by: run.stopAsked.by }, "inferred-from-crash");
        } else {
          endRun(b, run, { kind: "crashed", reason: signal.reason }, "inferred-from-crash");
        }
      }
      // The Stop holds for what the session never read too: none of it starts by itself.
      if (b.state.session?.id === sessionId)
        sessionClosed(b, sessionId, run?.stopAsked ? "stop" : "exited");
      // A run held for a setting the lost work stood against goes on a new session now.
      const admitted = activeRun(b.state);
      if (admitted?.state === "admitted") return dispatch(b, admitted);
      admitNext(b);
      return;
    }
  }
};

/**
 * A closed item's key again: the same content changes nothing, new content updates it in place,
 * and what comes beside its body is kept as an open item's would be — its words whole, what a
 * closing call wrote (a helper's call that came back after its run ended).
 */
const updateClosed = (
  b: StepBuilder,
  { runId, item: closed }: KeptClose,
  body: ItemBody,
  beside: { readonly detail?: string | undefined; readonly record?: CallRecord | undefined } = {},
): void => {
  const run = b.state.runs[runId];
  const settled = run?.end == null ? body : settledBody(body, run.end);
  if (beside.detail !== undefined) b.details.push({ itemId: closed.itemId, body: beside.detail });
  if (beside.record !== undefined) b.data.push({ itemId: closed.itemId, data: beside.record });
  if (contentDigest(settled) === closed.digest) return;
  b.emit({ _tag: "ItemUpdated", runId, itemId: closed.itemId, body: settled });
};

/** What a turn's end carries onto its run's: its cost, the context it left, why it broke off. */
const endFacts = (signal: Extract<ProviderSignal, { readonly kind: "turn-ended" }>): EndFacts => {
  const reason =
    signal.outcome.kind === "completed" || signal.outcome.kind === "failed"
      ? signal.outcome.reason
      : undefined;
  const detail = reason === undefined ? undefined : END_DETAILS[reason];
  return {
    ...(signal.outcome.kind === "usage-limited" && signal.outcome.credentialFingerprint
      ? { credentialFingerprint: signal.outcome.credentialFingerprint }
      : {}),
    ...(signal.costUsd === undefined ? {} : { costUsd: signal.costUsd }),
    ...(signal.context === undefined ? {} : { context: signal.context }),
    ...(detail === undefined ? {} : { detail }),
  };
};

/** The driver of the session `run` ran on, while it is the open one: whose limit refused it. */
const refusedBy = (b: StepBuilder, run: RunRecord): string | undefined => {
  const session = b.state.session;
  return session !== null && session.id === run.sessionId ? session.driver : undefined;
};

/**
 * A usage limit's end names whose limit it was, so a later switch of agent never renames it, and
 * the window that refused, when the driver named one.
 */
const limitEnd = (
  resetsAt: number | null,
  driver: string | undefined,
  window: string | undefined,
): RunEnd => ({
  kind: "usage-limit",
  resetsAt,
  ...(driver === undefined ? {} : { driver }),
  ...(window === undefined ? {} : { window }),
});

/** Why a message its agent dropped was not delivered. */
const NOT_TAKEN = "The agent would not take it.";

/** What a turn's outcome makes of its run, said in one place; the source is always the bridge's. */
const turnEnd = (
  run: RunRecord,
  outcome: TurnOutcome,
  driver: string | undefined,
  /** Its turn slept for good (`asleep`): the engine's close of its session ended nothing at work. */
  slept: boolean,
): RunEnd => {
  const stoppedBy = run.stopAsked?.by;
  switch (outcome.kind) {
    case "completed":
      return { kind: "completed" };
    case "interrupted":
      return stoppedBy !== undefined
        ? { kind: "stopped", by: stoppedBy }
        : run.awaitsMessage
          ? asleepEnd(run)
          : { kind: "failed", reason: AGENT_STOPPED_ITSELF, next: null };
    case "failed":
    case "unknown":
    case "undelivered":
      return { kind: "failed", reason: outcome.words, next: null };
    case "usage-limited":
      // Work its person stopped waits for no reset.
      return stoppedBy !== undefined
        ? { kind: "stopped", by: stoppedBy }
        : limitEnd(resetTime(outcome.resetsAt), driver, outcome.window);
    case "cut":
      return stoppedBy !== undefined
        ? { kind: "stopped", by: stoppedBy }
        : slept && outcome.cause === "session-closed"
          ? asleepEnd(run)
          : { kind: "crashed", reason: outcome.words ?? CUT_WORDS[outcome.cause] };
  }
};

/**
 * A call that comes back failed once the person asked its run to stop was stopped, not broken: the
 * agent's own refusal of the call it was stopped in (Claude Code's "The user doesn't want to
 * proceed with this tool use…") is the stop's echo, never a failure to fix.
 */
const stoppedCall = (body: ItemBody, run: RunRecord): ItemBody =>
  body.kind === "call" && body.state === "failed" && run.stopAsked !== null
    ? { ...body, state: "stopped" }
    : body;
