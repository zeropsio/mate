/**
 * The one ask a Mate's Needs you row stands for, read from its conversation: the request the engine
 * names as the one it waits on (`waitedOn`, the server's `conversationRow.ts`), so what a press
 * opens is what the row's words said.
 */
import {
  BOARD_ASK_ACTIVITY_KIND,
  GITHUB_SEND_ASK_ACTIVITY_KIND,
  MIRROR_ASK_ACTIVITY_KIND,
  ORIGIN_ASK_ACTIVITY_KIND,
  START_ASK_ACTIVITY_KIND,
  VAULT_ASK_ACTIVITY_KIND,
} from "@t3tools/client-runtime/data";
import {
  derivePendingRequests,
  type PendingApproval,
  type PendingUserInput,
} from "@t3tools/client-runtime/pending-requests";
import type { OrchestrationThreadActivity } from "@t3tools/contracts";

/** The asks that have a card of their own in the conversation. */
const CARD_KINDS = {
  [ORIGIN_ASK_ACTIVITY_KIND]: "origin",
  [MIRROR_ASK_ACTIVITY_KIND]: "mirror",
  [GITHUB_SEND_ASK_ACTIVITY_KIND]: "github-send",
  [BOARD_ASK_ACTIVITY_KIND]: "board",
  [VAULT_ASK_ACTIVITY_KIND]: "vault",
  [START_ASK_ACTIVITY_KIND]: "start",
} as const;

type CardKind = (typeof CARD_KINDS)[keyof typeof CARD_KINDS];

export type WaitingAsk =
  | { readonly kind: CardKind; readonly requestId: string }
  | { readonly kind: "approval"; readonly requestId: string; readonly approval: PendingApproval }
  | { readonly kind: "question"; readonly requestId: string; readonly question: PendingUserInput };

const isCardKind = (kind: string): kind is keyof typeof CARD_KINDS =>
  Object.hasOwn(CARD_KINDS, kind);

/**
 * The open ask of these activities a row stands for: the first of the run at work, else the first
 * card left open, else the first question; `null` where nothing is open.
 */
export function waitingAskOf(
  activities: ReadonlyArray<OrchestrationThreadActivity>,
  latestTurnId: string | null,
): WaitingAsk | null {
  const { approvals, userInputs } = derivePendingRequests([...activities]);
  const turnOf = new Map(
    activities.flatMap(({ payload, turnId }) => {
      const requestId = (payload as { readonly requestId?: unknown } | null)?.requestId;
      return typeof requestId === "string" ? [[requestId, turnId as string | null] as const] : [];
    }),
  );
  const open: ReadonlyArray<{ readonly ask: WaitingAsk; readonly at: string }> = [
    ...activities.flatMap(({ kind, payload, createdAt }) => {
      if (!isCardKind(kind)) return [];
      const { requestId, state } = payload as {
        readonly requestId: string;
        readonly state: string;
      };
      return state === "open"
        ? [{ ask: { kind: CARD_KINDS[kind], requestId }, at: createdAt }]
        : [];
    }),
    ...approvals.map((approval) => ({
      ask: { kind: "approval" as const, requestId: approval.requestId, approval },
      at: approval.createdAt,
    })),
    ...userInputs.map((question) => ({
      ask: { kind: "question" as const, requestId: question.requestId, question },
      at: question.createdAt,
    })),
  ];
  const rank = ({ ask }: { readonly ask: WaitingAsk }) =>
    latestTurnId !== null && turnOf.get(ask.requestId) === latestTurnId
      ? 0
      : ask.kind === "question"
        ? 2
        : 1;
  return open.toSorted((a, b) => rank(a) - rank(b) || a.at.localeCompare(b.at))[0]?.ask ?? null;
}
