/**
 * `decideCrew(state, envelope, now)`: every rule of a Mate's crew, pure. One writer per crew; it
 * never waits on a driver, a copy or a check.
 *
 * - **Out**, the crew asks for effects: a `crew.deliver` to a crewmate's conversation (a card or
 *   a person's message as a turn, a Stop, a new session, its agent, a seam row), and the git work
 *   in its copy as a chain (`crew.checkpoint → crew.mergeIn → crew.check → crew.land`).
 * - **In**, it reads each crewmate's conversation through a cursor: a run admitted, reached, ended
 *   (with its cost and why), the agent's last message, a compaction.
 * - **Timers** are wakes on the crew owner: the lead's spacing, a task left unattended, the run's
 *   working time, a claim's request, a redeploy's reads.
 *
 * After every accepted input the crew advances: each free crewmate's open task goes on in a
 * running run (rework, a nudge, a landing, a pause's carry-on), or its next queued task starts;
 * the lead is woken for the next review or question, its run's finish, or its plan when the run
 * has nothing planned and nothing waits on the person; the run's clock follows its crew's work; a
 * run for a Board task tells HQ its progress once it moved (`tellTaskProgress`).
 * The machines (`crewMachines`), the rotation table (`rotationDecision`), the routing
 * (`crewRouting`), the versions (`crewVersions`) and the door (`crewAccess`) are the guards.
 *
 * @module crew/engine/decide
 */
import type { CrewDecision, CrewEnvelope, CrewInput } from "./command.ts";
import { frozenHosts, type CrewState } from "./state.ts";
import { Rejected, Builder } from "./decide.step.ts";
import { settle } from "./decide.advance.ts";
import { tool } from "./decide.tools.ts";
import { followFrom, observed } from "./decide.observed.ts";
import { readCopyAgain, readDeploy, loginsChanged, recovered } from "./decide.host.ts";
import { pressed, upNextGoes } from "./decide.presses.ts";
import { settled } from "./decide.effects.ts";
import { askAgainForCopies, returnCopy } from "./decide.copies.ts";
import {
  followReport,
  boardTaskStopped,
  releaseOnceStarted,
  tellTaskProgress,
  usageRead,
} from "./decide.run.ts";
import { wakeFired } from "./decide.wakes.ts";
import { crewNeedsYou } from "./project.ts";

export const decideCrew = (state: CrewState, envelope: CrewEnvelope, now: number): CrewDecision => {
  const b = new Builder(state, envelope, now);
  try {
    handle(b, envelope.input);
    if (b.state.applied !== null) settle(b, (at) => crewNeedsYou(at, now).length > 0);
    followReport(b);
    releaseOnceStarted(b);
    tellTaskProgress(b, state, crewNeedsYou);
  } catch (error) {
    if (error instanceof Rejected) {
      const { reason, detail, about } = error;
      return {
        _tag: "Reject",
        rejection: { reason, detail, ...(about === undefined ? {} : { about }) },
      };
    }
    throw error;
  }
  return {
    _tag: "Accept",
    step: {
      events: b.events,
      effects: b.effects,
      result: {
        _tag: "Accepted",
        seq: b.state.headSeq,
        ...(b.reply === undefined ? {} : { reply: b.reply }),
        ...(b.taskIds.length === 0 ? {} : { taskIds: b.taskIds }),
      },
    },
  };
};

const handle = (b: Builder, input: CrewInput): void => {
  switch (input._tag) {
    case "ReturnCopy":
      b.reply = returnCopy(b, input);
      return;
    case "Press":
      return pressed(
        b,
        input.press,
        input.door.refusal,
        input.home,
        input.seen,
        input.hosts,
        input.otherAtWork,
        input.mate,
        input.shown,
        input.pressId,
      );
    case "Tool":
      return tool(b, input.handle, input.call);
    case "Observed":
      return observed(b, input.conversationId, input.from, input.upTo, input.events);
    case "FollowFrom":
      return followFrom(b, input.records);
    case "Gauge":
      return usageRead(b, input.login, input.windows);
    case "LoginsChanged":
      return loginsChanged(b, input.logins);
    case "WakeFired":
      return wakeFired(b, input.wakeId);
    case "EffectSettled":
      return settled(b, input.effectId, input.outcome);
    case "ShippedRead":
      // A read of a landing the task no longer stands on (landed again since) says nothing of it.
      for (const read of input.read) {
        const task = b.state.tasks[read.taskId];
        if (task?.state !== "landed" || task.landedCommit !== read.commit) continue;
        if (
          task.shipRead?.commit === read.commit &&
          task.shipRead.shipped === read.shipped &&
          task.shipRead.on === read.on
        )
          continue;
        b.emit({
          _tag: "TaskUpdated",
          taskId: task.id,
          set: {
            shipRead: {
              commit: read.commit,
              shipped: read.shipped,
              ...(read.on === undefined ? {} : { on: read.on }),
            },
          },
        });
      }
      return;
    case "Recovered":
      return recovered(b);
    case "ProcessesMoved":
      for (const host of frozenHosts(b.state)) readDeploy(b, host);
      return;
    case "RoomMade":
      return askAgainForCopies(b);
    case "CopyReads":
      readCopyAgain(b, input.handle);
      return;
    case "YourTurn":
      return upNextGoes(b);
    case "BoardTaskStopped":
      return boardTaskStopped(b, input.task, input.take);
    case "Configure":
      if (JSON.stringify(b.state.timing) !== JSON.stringify(input.timing)) {
        b.emit({ _tag: "CrewConfigured", timing: input.timing });
      }
      return;
  }
};
