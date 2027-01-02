import { proposalIsOffer, sentToName } from "@t3tools/client-runtime/zerops/model";
import type { TimelineEntry } from "../../../session-logic";
import { boardAskRowId } from "../../zerops/board/boardAsk.logic";
import { githubSendAskRowId } from "../../zerops/githubSend/githubSendAsk.logic";
import { mirrorAskRowId } from "../../zerops/mirror/mirrorAsk.logic";
import { vaultAskOf } from "../../zerops/vault/vaultRequest.logic";
import type { ConversationTurn } from "../conversation.logic";
import type { TimelineRowsInput } from "./input";
import type { TaskBriefs } from "./personRows.logic";
import type { RecordItem, AskRow, AwaitedMateAnswer } from "./row";

/**
 * What the turn asked the person for, in the order it asked.
 */
export function turnAsks(
  turn: ConversationTurn,
  items: ReadonlyArray<RecordItem>,
  atWork: boolean,
  input: Pick<
    TimelineRowsInput,
    "originAsks" | "mirrorAsks" | "githubSendAsks" | "startAsks" | "boardAsks"
  >,
  { briefTasks, crewRefusals, askHeads }: TaskBriefs,
): ReadonlyArray<AskRow> {
  const turnIds = new Set([turn.turnId, ...turn.stretches.map((stretch) => stretch.turnId)]);
  // What it asked the person for, in the order it asked: each its own card under the answer,
  // where it stays through its life — answered, put off or replaced, only its presses turn into
  // words (the owner, 2026-12-02: a card that changed its look once confirmed "is really
  // disruptive").
  const asks: AskRow[] = [];
  // What the run leaves for the person — a release it offered (`proposalIsOffer`), a call of its
  // HQ refused — stands once its Mate is no longer at work on it (`atWork`). While it works the
  // Mate has it and is on it. What the Mate waits on (an ask) stands at once.
  for (const item of items) {
    if (item.kind !== "operation") continue;
    if (atWork && item.operation.proposal !== undefined && proposalIsOffer(item.operation.proposal))
      continue;
    if (vaultAskOf(item.operation) !== null)
      asks.push({
        kind: "vault-request",
        id: `vault-request:${item.operation.key}`,
        createdAt: item.operation.anchorAt,
        operation: item.operation,
      });
    else if (item.operation.proposal !== undefined)
      asks.push({
        kind: "proposal",
        id: `proposal:${item.operation.key}`,
        createdAt: item.operation.anchorAt,
        operation: item.operation,
      });
  }
  for (const ask of input.originAsks ?? []) {
    if (!turnIds.has(ask.turnId)) continue;
    asks.push({
      kind: "origin-request",
      id: `origin-request:${ask.requestId}`,
      createdAt: ask.createdAt,
      requestIds: ask.requestIds,
    });
  }
  for (const ask of input.mirrorAsks ?? []) {
    if (!turnIds.has(ask.turnId)) continue;
    asks.push({
      kind: "mirror-request",
      id: mirrorAskRowId(ask.requestId),
      createdAt: ask.createdAt,
      requestId: ask.requestId,
    });
  }
  for (const ask of input.githubSendAsks ?? []) {
    if (!turnIds.has(ask.turnId)) continue;
    asks.push({
      kind: "github-send-request",
      id: githubSendAskRowId(ask.requestId),
      createdAt: ask.createdAt,
      requestId: ask.requestId,
    });
  }
  for (const ask of input.startAsks ?? []) {
    if (!turnIds.has(ask.turnId)) continue;
    asks.push({
      kind: "start-request",
      id: `start-request:${ask.requestId}`,
      createdAt: ask.createdAt,
      ask,
    });
  }
  for (const ask of input.boardAsks ?? []) {
    if (!turnIds.has(ask.turnId)) continue;
    const source = ask.taskId === null ? undefined : briefTasks.get(ask.taskId);
    const crewRefused = crewRefusals.get(ask.taskId);
    asks.push({
      kind: "board-request",
      id: boardAskRowId(ask.requestId),
      createdAt: ask.createdAt,
      requestId: ask.requestId,
      ...(ask.taskId === null ? {} : { putTaskId: ask.taskId }),
      ...(ask.taskId === null || source === undefined || askHeads.get(ask.taskId) !== ask.requestId
        ? {}
        : {
            task: {
              taskId: ask.taskId,
              source,
              ...(crewRefused === undefined ? {} : { crewRefused }),
            },
          }),
    });
  }
  asks.sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt));
  return asks;
}

/**
 * The answers this conversation waits for, oldest ask first: each message it sent
 * (`zerops_message_mate`, as its result says) that no message in it answers yet
 * (`mateMessage.inReplyTo`).
 */
export function awaitedMateAnswers(
  entries: ReadonlyArray<TimelineEntry>,
): ReadonlyArray<AwaitedMateAnswer> {
  const answered = new Set<string>();
  for (const entry of entries) {
    const reply = entry.kind === "message" ? entry.message.mateMessage?.inReplyTo : undefined;
    if (reply !== undefined) answered.add(reply);
  }
  const awaited: AwaitedMateAnswer[] = [];
  for (const entry of entries) {
    if (entry.kind !== "work" && entry.kind !== "generic-call") continue;
    const sent = entry.entry.mateMessageSent;
    if (sent === undefined || answered.has(sent.id)) continue;
    awaited.push({
      id: sent.id,
      projectId: sent.to.projectId,
      name: sentToName(sent),
      words: sent.words,
      askedAt: entry.entry.createdAt,
    });
  }
  return awaited;
}
