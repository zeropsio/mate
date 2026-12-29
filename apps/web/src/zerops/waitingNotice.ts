/** What a notice says of a Mate that rings: who asks and what, in the words of its Needs you row. */
import {
  heldAskOf,
  rowAgentActivity,
  threadAgentActivity,
  type ZeropsAgentActivity,
} from "@t3tools/client-runtime/data";
import { crewPossessive } from "@t3tools/client-runtime/zerops/crew/phrases";
import { askedMateNames } from "@t3tools/client-runtime/zerops/model";
import { ThreadId, type EnvironmentId, type MateAttentionQuestion } from "@t3tools/contracts";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import { maskSecrets, messagePreviewText } from "@t3tools/shared/messagePreview";

import { liveStepWords } from "./liveStep";
import { isMateWait, type WaitingMate } from "./waiting.logic";
import { waitingNotice, type WaitNotice } from "./waitingKinds";
import { waitingRowOf } from "./waitingRow";

/** What HQ's live overview says a chat is up to; none while it is not of now, or holds no such chat. */
function toldActivity(
  overview: MateLiveView | undefined,
  { threadId }: MateAttentionQuestion,
  environmentId: EnvironmentId,
): ZeropsAgentActivity | undefined {
  if (overview?.presence.overview !== "live") return undefined;
  const row = overview.conversations?.find(
    ({ conversationId }) => ThreadId.make(conversationId) === threadId,
  );
  const reading = { nowMs: Date.now(), liveStepWords };
  if (row !== undefined) return rowAgentActivity(row, environmentId, undefined, reading);
  const { main } = overview;
  return main?.id === threadId
    ? threadAgentActivity({ ...main, environmentId }, undefined, reading)
    : undefined;
}

/**
 * What a chat asks, as Needs you says it. The overview may trail the ask, so its words count only
 * where it tells of the same kind of wait.
 */
export function askNotice(
  question: MateAttentionQuestion,
  mate: {
    readonly place: Pick<WaitingMate, "projectId" | "name" | "tint" | "shape"> & {
      readonly environmentId: EnvironmentId;
    };
    readonly overview: MateLiveView | undefined;
    /** Whether the viewer answers it, or only looks on: a colleague's Mate. */
    readonly yours: boolean;
  },
): WaitNotice | undefined {
  const { place, overview, yours } = mate;
  const told = toldActivity(overview, question, place.environmentId);
  const activity = told?.kind === question.kind ? told : undefined;
  const held = question.id === undefined ? undefined : heldAskOf(overview?.asks ?? {}, question.id);
  const row = waitingRowOf(
    {
      kind: "mate",
      projectId: place.projectId,
      sourceKey: question.threadId,
      question: question.kind,
      turnId: question.turnId,
      ...(held === undefined ? {} : { held }),
    },
    {
      mates: new Map([[place.projectId, { place, activity }]]),
      faceOf: () => place,
      crews: new Map(),
      appNames: new Map(),
      sharedAccounts: new Set(),
    },
  );
  return isMateWait(row) ? waitingNotice(row, yours) : undefined;
}

/** What rings of a Mate: a chat of its own, by its title, or its crew's ask in its row's words. */
type Rung = { readonly name: string; readonly title: string } & (
  | { readonly kind: "crew"; readonly word: string }
  | { readonly kind: "input" | "completion"; readonly asks?: WaitNotice | undefined }
);

/** What a notice of a ring says: who, what, and its press; masked, a question cut to a preview. */
export function ringWords(ring: Rung): {
  readonly title: string;
  readonly body: string | undefined;
  readonly word: string;
} {
  const name = askedMateNames({ mateName: ring.name }).mate || ring.name;
  if (ring.kind === "crew")
    return {
      title: maskSecrets(ring.title),
      body: `${crewPossessive(name)} crew`,
      word: ring.word,
    };
  if (ring.kind === "input" && ring.asks !== undefined) {
    const { title, body, word } = ring.asks;
    return {
      title: maskSecrets(title),
      body: body === undefined ? undefined : (messagePreviewText(body) ?? undefined),
      word,
    };
  }
  return {
    title: `${name} · ${ring.kind === "completion" ? "Thread completed" : "Thread failed"}`,
    body: maskSecrets(ring.title),
    word: "Open thread",
  };
}
