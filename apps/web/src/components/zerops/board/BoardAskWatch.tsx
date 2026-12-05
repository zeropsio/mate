/**
 * The conversation's watch over its open board asks, drawn or not: a card may stand far above the
 * end, in turns the conversation has not read. Every one still open counts in one row above the
 * composer (`boardAsksOpen`, `BoardProposalsRow`), lit while one of their cards is in view; its
 * press opens them together in the dialog this watch holds, which outlives the row when the last
 * one is put.
 */
import {
  BOARD_ASK_ACTIVITY_KIND,
  type BoardAskActivityPayload,
} from "@t3tools/client-runtime/data";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { OrchestrationThreadActivity, ScopedThreadRef } from "@t3tools/contracts";
import { useEffect, useMemo, useState } from "react";

import { useThreadDetail } from "~/state/entities";
import { dockAsk, undockAsk } from "../../ask/askReveal";
import { ComposerAskFace } from "../../chat/ComposerAsk";
import { boardAsksOpen } from "./boardAsk.logic";
import { BoardAskCardContainer } from "./BoardAskCardContainer";
import {
  BoardProposalsDialog,
  BoardProposalsRow,
  heldProposals,
  type OpenBoardProposal,
} from "./BoardProposalsDock";

/** The row's one place in the composer's top. */
const PROPOSALS_ROW = "board-proposals";

/** The open proposals as one string — a line each: its request, title and how many tasks. */
const selectOpen = (detail: { readonly activities?: unknown } | null): string => {
  const activities = detail?.activities as ReadonlyArray<OrchestrationThreadActivity> | undefined;
  const open = new Set(boardAsksOpen(activities));
  return (activities ?? [])
    .flatMap((activity) => {
      if (activity.kind !== BOARD_ASK_ACTIVITY_KIND) return [];
      const payload = activity.payload as BoardAskActivityPayload;
      if (!open.has(payload.requestId)) return [];
      const tasks = payload.plan != null && payload.plan.length > 0 ? payload.plan.length : 1;
      return [
        [payload.requestId, payload.title.replaceAll(/\s+/gu, " "), String(tasks)].join("\t"),
      ];
    })
    .join("\n");
};

const proposalsOf = (key: string): ReadonlyArray<OpenBoardProposal> =>
  key === ""
    ? []
    : key.split("\n").map((line) => {
        const [requestId = "", title = "", tasks = "1"] = line.split("\t");
        return { requestId, title, tasks: Number(tasks) };
      });

export function BoardAskWatch({ threadRef }: { readonly threadRef: ScopedThreadRef | null }) {
  const key = useThreadDetail(threadRef, selectOpen);
  const proposals = useMemo(() => proposalsOf(key), [key]);
  const threadKey = threadRef === null ? null : scopedThreadKey(threadRef);
  // The dialog's cards while it is open, kept as it closes so it fades out whole; another
  // conversation opened closes it.
  const [dialog, setDialog] = useState<{
    readonly open: boolean;
    readonly thread: string | null;
    readonly held: ReadonlyArray<string>;
  }>({ open: false, thread: null, held: [] });
  const open = dialog.open && dialog.thread === threadKey;
  // A proposal asked while the dialog is open joins it at the end.
  const held = open ? heldProposals(dialog.held, proposals) : dialog.held;
  if (held !== dialog.held) setDialog({ ...dialog, held });
  const any = proposals.length > 0;
  useEffect(() => {
    if (threadRef === null || threadKey === null || proposals.length === 0) return;
    dockAsk(threadKey, {
      askId: PROPOSALS_ROW,
      place: "proposals",
      cards: proposals.map(({ requestId }) => requestId),
      render: () => (
        <BoardProposalsRow
          face={<ComposerAskFace environmentId={threadRef.environmentId} />}
          onOpen={() =>
            setDialog({ open: true, thread: threadKey, held: heldProposals([], proposals) })
          }
          proposals={proposals}
        />
      ),
    });
  }, [proposals, threadKey, threadRef]);
  useEffect(() => {
    if (threadKey === null || !any) return;
    return () => undockAsk(threadKey, PROPOSALS_ROW);
  }, [any, threadKey]);
  if (threadRef === null) return null;
  return (
    <BoardProposalsDialog
      cards={held.map((requestId) => (
        <BoardAskCardContainer
          environmentId={threadRef.environmentId}
          key={requestId}
          requestId={requestId}
          threadRef={threadRef}
        />
      ))}
      onOpenChange={(next) => setDialog((was) => ({ ...was, open: next }))}
      open={open}
    />
  );
}
