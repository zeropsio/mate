/**
 * A crewmate's row in the Crew tab — the menu's Mate row: its face wearing
 * its state, its name and a time, what it is on, its current step, and, when
 * it needs you, what for and the presses that settle it (the "Mate Crew Tab"
 * board, approved 2026-09-29).
 *
 * - Line 2 is what it is on — its task, as you or the lead put it — or, while
 *   it is on nothing, its job in the person's words, muted.
 * - Line 3 is its current step while it works (the thread's live step, D5),
 *   else where its task stands ("Done · the lead is checking it"), muted.
 * - What it needs from you follows, one line each, in ink — red only for
 *   something broken — with its presses; the face asks and an amber dot says
 *   so. What waits next is its last line. Rows never reorder.
 *
 * No status word, no version, no handle, no task number: the face carries the
 * state, and the words are the person's. Every word comes from the crew
 * phrases; this module only picks which.
 *
 * Pure: the thread's facts are handed in (`CrewRowThread`), read by the one
 * status resolver where the tab draws.
 */
import {
  CREW_CARRY_ON_MESSAGE,
  CREW_ROW_VERBS,
  crewAskLeadToReviewMessage,
  crewAskToCommitWord,
  crewCommitEditAsk,
  crewGoneDependency,
  crewNeedSentence,
  crewPreviewRecovery,
  crewShipAsk,
  crewShipAskPress,
  crewReworkMessage,
  crewRowVerbLine,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { crewPieceRead } from "@t3tools/client-runtime/zerops/crew/crewPieceStands";
import {
  crewNeedOwner,
  crewNeedsByHandle,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { crewAgentRefusal } from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import type { CrewAttention, CrewCommand, CrewSnapshot } from "@t3tools/contracts";

import { crewLimitPresses, type CrewOpenLogin } from "./crewLimit.logic";

/**
 * Where a press came from, so its refusal shows beside it (`useCrewCommand`'s
 * `origin`): the mode line, the head's menu, *Ask Fen to ship them*, one
 * crewmate's row.
 */
export const CREW_ORIGIN = {
  run: "run",
  deliver: "deliver",
  ports: "ports",
  crewmate: (handle: string) => `crewmate:${handle}`,
} as const;

interface Labelled {
  readonly label: string;
  /** What it does: its tooltip. */
  readonly line: string;
}

export type CrewRowAction =
  /** Opens the answer box right in the row. */
  | (Labelled & {
      readonly kind: "answer";
      readonly handle: string;
      readonly taskId: string | null;
    })
  /** The task's review, where it goes into the Mate's code. */
  | (Labelled & { readonly kind: "review"; readonly taskId: string })
  /** Its copy of the app (`useCrewTry`). */
  | (Labelled & { readonly kind: "try"; readonly handle: string })
  /** A draft the Mate is handed, confirmed first. */
  | (Labelled & { readonly kind: "ask"; readonly ask: string })
  | (Labelled & { readonly kind: "command"; readonly command: CrewCommand });

export function crewDeliveryFix(
  crew: CrewSnapshot,
  handle: string,
  deliveryId: string | undefined,
  mateName: string,
  clock: Parameters<typeof crewNeedSentence>[3],
) {
  const needs = crewNeedsByHandle(crew.attention, crew.crewmates).get(handle);
  const row = needs?.find(
    ({ id }) =>
      deliveryId === undefined || id === deliveryId || `${crew.crewId}/${id}` === deliveryId,
  );
  if (row?.kind !== "delivery-failed") return null;
  const [action] = crewNeedActions(row, crew, mateName, []);
  return {
    words: crewNeedSentence(row, crew, mateName, clock),
    action: action?.kind === "command" ? action : null,
  };
}

const labelled = (verb: keyof typeof CREW_ROW_VERBS, mateName: string): Labelled => ({
  label: CREW_ROW_VERBS[verb],
  line: crewRowVerbLine(verb, mateName),
});

/**
 * What a need lets you press, in order — never a press that could do
 * nothing: the review only for a task, *Try it* only for a crewmate with a
 * copy of the app.
 */
export function crewNeedActions(
  row: CrewAttention,
  crew: Pick<CrewSnapshot, "crewmates" | "hosts" | "board" | "revision" | "run" | "attention">,
  mateName: string,
  /** The logins held work can go on with now (`crewOpenLogins`). */
  openLogins: ReadonlyArray<CrewOpenLogin>,
): ReadonlyArray<CrewRowAction> {
  const { taskId, handle } = row;
  const drop = (id: string): CrewRowAction => ({
    kind: "command",
    ...labelled("dropIt", mateName),
    command: { _tag: "discard", taskId: id },
  });
  // A piece gone wrong starts again as itself: what depends on it keeps waiting for it.
  const afresh = (id: string): CrewRowAction => ({
    kind: "command",
    ...labelled("startAfresh", mateName),
    command: { _tag: "taskAfresh", taskId: id },
  });
  const review = (id: string, verb: "review" | "reviewWhatItHas" | "reviewItYourself") =>
    ({ kind: "review", ...labelled(verb, mateName), taskId: id }) as const;
  switch (row.kind) {
    // Never the same agent while its plan is used up (`crewLimitPresses`). With no way on, the
    // row's words say until when.
    case "usage-limit":
      return crewLimitPresses(row, crew, openLogins).map(
        ({ label, line, command }): CrewRowAction => ({ kind: "command", label, line, command }),
      );
    case "copy-missing":
      return handle === null
        ? []
        : [
            {
              kind: "command",
              ...labelled("rebuildCopy", mateName),
              command: { _tag: "rebuildCopy", handle },
            },
          ];
    case "interrupted": {
      if (handle === null) return [];
      // The engine's crew raises the row itself, with no operation: the row is what continues.
      if (row.operation === undefined) {
        if (crew.revision === undefined) return [];
        const engineRow = (tag: "operationContinue" | "operationDiscard") =>
          ({ _tag: tag, handle, operationId: row.id }) as const;
        return [
          {
            kind: "command",
            // Its copy couldn't be read: no work carries on, the copy is read again.
            ...labelled(row.retry === true ? "readAgain" : "carryOn", mateName),
            command: engineRow("operationContinue"),
          },
          ...(taskId === null
            ? []
            : [
                {
                  kind: "command" as const,
                  ...labelled("dropIt", mateName),
                  command: engineRow("operationDiscard"),
                },
              ]),
        ];
      }
      const continuation: CrewRowAction = {
        kind: "command",
        ...labelled("carryOn", mateName),
        command: { _tag: "operationContinue", handle, operationId: row.operation.id },
      };
      return row.operation.kind === "landing" || row.operation.taskId === null
        ? [continuation]
        : [
            continuation,
            {
              kind: "command",
              ...labelled("dropIt", mateName),
              command: { _tag: "operationDiscard", handle, operationId: row.operation.id },
            },
          ];
    }
    case "draft-follow-refused":
      // The engine hands the tree's work to the branch the pool trees share again (the Draft's, or
      // the run's own on main), following it if it moved.
      return handle === null
        ? []
        : [
            {
              kind: "command",
              ...labelled("tryAgain", mateName),
              command: { _tag: "operationContinue", handle, operationId: row.id },
            },
          ];
    case "delivery-failed": {
      // One the crew sent to no crewmate stands on the lead's row; its presses name that crewmate.
      const owner = crewNeedOwner(row, crew.crewmates);
      if (owner === null) return [];
      const deliveryRow = (tag: "operationContinue" | "operationDiscard") =>
        ({ _tag: tag, handle: owner, operationId: row.id }) as const;
      return [
        ...(row.retry === true
          ? [
              {
                kind: "command" as const,
                ...labelled("sendAgain", mateName),
                command: deliveryRow("operationContinue"),
              },
            ]
          : []),
        {
          kind: "command",
          ...labelled("leaveRow", mateName),
          command: deliveryRow("operationDiscard"),
        },
      ];
    }
    // The Mate's copy follows the Draft again at the next landing; Leave it takes the row away.
    case "draft-copy-behind":
    case "draft-refused":
      return handle === null
        ? []
        : [
            // The crew's last work in no Draft yet: the Mate ships it, and nothing is dropped.
            ...(row.unshipped === true && row.text !== null
              ? [
                  {
                    kind: "ask" as const,
                    ...crewShipAskPress(mateName),
                    ask: crewShipAsk(row.text),
                  },
                ]
              : []),
            {
              kind: "command",
              ...labelled("leaveRow", mateName),
              command: { _tag: "operationDiscard", handle, operationId: row.id },
            },
          ];
    case "deploy-unreadable":
      return row.host === null
        ? []
        : [
            {
              kind: "command",
              ...labelled("thawHost", mateName),
              command: { _tag: "thawHost", host: row.host },
            },
          ];
    case "conversation-copy":
      return handle === null || row.copyAssignment === undefined
        ? []
        : [
            {
              kind: "command",
              ...labelled("useCrewCopy", mateName),
              command: {
                _tag: "useCrewCopy",
                handle,
                threadId: row.copyAssignment.threadId,
                expectedPath: row.copyAssignment.currentPath,
              },
            },
          ];
    case "question":
      return handle === null
        ? []
        : [{ kind: "answer", ...labelled("answer", mateName), handle, taskId }];
    case "nothing-planned":
    case "stands-still":
    case "finish-left": {
      // The lead planned nothing, left it still or could not finish: your words are its next turn,
      // or the run ends as done or not. A crew with no lead to tell only ends it.
      const run = crew.run;
      return run === null
        ? []
        : [
            ...(handle === null
              ? []
              : [
                  { kind: "answer" as const, ...labelled("reply", mateName), handle, taskId: null },
                ]),
            // Its landed work moved: no finish verifies it, and Stop keeps what landed.
            ...(row.unverified === true
              ? []
              : [
                  {
                    kind: "command" as const,
                    ...labelled("finishRun", mateName),
                    command: { _tag: "finish" as const, runId: run.id },
                  },
                ]),
            {
              kind: "command",
              ...labelled("stopRun", mateName),
              command: { _tag: "stop", runId: run.id },
            },
          ];
    }
    case "landing-wait":
      return [
        {
          kind: "ask",
          label: crewAskToCommitWord(mateName),
          line: crewRowVerbLine("askToCommit", mateName),
          ask: crewCommitEditAsk(row.paths),
        },
      ];
    case "ready-to-land": {
      if (taskId === null) return [];
      const writer = crew.crewmates.find((mate) => mate.handle === handle)?.kind === "writer";
      return writer && handle !== null
        ? [review(taskId, "review"), { kind: "try", ...labelled("tryIt", mateName), handle }]
        : [review(taskId, "review")];
    }
    case "plan":
      return [];
    case "show-on-dev": {
      if (row.host === null) return [];
      const claim = crew.hosts.find((host) => host.host === row.host)?.claim;
      const target = {
        host: row.host,
        ...(claim?.requestId === undefined ? {} : { requestId: claim.requestId }),
      };
      const notNow: CrewRowAction = {
        kind: "command",
        ...labelled("notNow", mateName),
        command: { _tag: "claimDeny", ...target },
      };
      // Already let and waiting for its step to end: Not now takes it back.
      if (claim?.grantWaiting === true) return [notNow];
      const allow: CrewRowAction = {
        kind: "command",
        ...labelled(claim?.refusal === undefined ? "letIt" : "tryAgain", mateName),
        command: { _tag: "claimGrant", ...target },
      };
      return claim?.refusal === "missing-server"
        ? [{ kind: "ask", ...crewPreviewRecovery(row.host, mateName) }, allow, notNow]
        : [allow, notNow];
    }
    case "conflict":
      return taskId === null
        ? []
        : [
            {
              kind: "command",
              ...labelled("askToSortOut", mateName),
              command: { _tag: "askResolve", taskId },
            },
            afresh(taskId),
          ];
    case "check-failed":
      return taskId === null
        ? []
        : [
            {
              kind: "command",
              ...labelled("askToFix", mateName),
              command: { _tag: "askFix", taskId },
            },
            afresh(taskId),
          ];
    case "cant-start":
      // The engine starts the queued task again, admission and all.
      return taskId === null
        ? []
        : [
            {
              kind: "command",
              ...labelled("tryAgain", mateName),
              command: { _tag: "taskRetry", taskId },
            },
          ];
    case "parked":
      // A stopped task queues again, or never goes in; one stopped on a step of its way that
      // failed goes on from that step.
      return taskId === null
        ? []
        : [
            row.operation === undefined || handle === null
              ? {
                  kind: "command",
                  ...labelled("tryAgain", mateName),
                  command: { _tag: "taskRetry", taskId },
                }
              : {
                  kind: "command",
                  ...labelled("carryOn", mateName),
                  command: { _tag: "operationContinue", handle, operationId: row.operation.id },
                },
            afresh(taskId),
            drop(taskId),
          ];
    case "stalled":
      // Its queue waits behind it: carry it on as you, review what it has, or drop it.
      return taskId === null || handle === null
        ? []
        : [
            {
              kind: "command",
              ...labelled("carryOn", mateName),
              command: { _tag: "message", handle, text: CREW_CARRY_ON_MESSAGE, attachments: [] },
            },
            review(taskId, "reviewWhatItHas"),
            afresh(taskId),
            drop(taskId),
          ];
    case "dependency-gone": {
      // What it waits for will not go in: stop waiting for it, or drop this too.
      if (taskId === null) return [];
      const task = crew.board.tasks.find((entry) => entry.id === taskId);
      const gone = task === undefined ? undefined : crewGoneDependency(task, crew.board.tasks);
      return task === undefined || gone === undefined
        ? [drop(taskId)]
        : [
            {
              kind: "command",
              ...labelled("startAnyway", mateName),
              command: {
                _tag: "taskEdit",
                taskId,
                dependsOn: task.dependsOn.filter((id) => id !== gone.id),
                // The engine's crew writes an edit only over the task as this board showed it.
                seen: { state: crewPieceRead(task).stage, attempts: task.attempts },
              },
            },
            drop(taskId),
          ];
    }
    case "dependency-elsewhere":
      // The crew's next run brings what it waits for; starting it sooner would build on code
      // without it, so the only press is to drop it.
      return taskId === null ? [] : [drop(taskId)];
    case "sent-back": {
      // No run sends it back: ask its crewmate as you, with the review's note, or drop it.
      const task = crew.board.tasks.find((entry) => entry.id === taskId);
      return taskId === null || handle === null || task === undefined
        ? []
        : [
            {
              kind: "command",
              ...labelled("askToRework", mateName),
              command: {
                _tag: "message",
                handle,
                text: crewReworkMessage(task.number, row.text),
                attachments: [],
              },
            },
            afresh(taskId),
            drop(taskId),
          ];
    }
    case "review-wait": {
      // Nobody reviews it: ask the lead as you, or review it yourself and add it from there.
      if (taskId === null) return [];
      const lead = crew.crewmates.find((mate) => mate.kind === "lead");
      const task = crew.board.tasks.find((entry) => entry.id === taskId);
      const yourself = review(taskId, "reviewItYourself");
      return lead === undefined || task === undefined
        ? [yourself]
        : [
            {
              kind: "command",
              ...labelled("askTheLead", mateName),
              command: {
                _tag: "message",
                handle: lead.handle,
                text: crewAskLeadToReviewMessage(task.number),
                attachments: [],
              },
            },
            yourself,
          ];
    }
  }
}

/**
 * Whether the reader has a way on with a broken piece's need, so the run waits on them for it: its
 * builder's page where its agent refused it (another model there), else a command its row offers.
 */
export function crewNeedFixable(
  row: CrewAttention,
  crew: Parameters<typeof crewNeedActions>[1],
  mateName: string,
  openLogins: ReadonlyArray<CrewOpenLogin>,
): boolean {
  if (row.handle !== null && crewAgentRefusal(row) !== null) return true;
  return crewNeedActions(row, crew, mateName, openLogins).some((act) => act.kind === "command");
}
