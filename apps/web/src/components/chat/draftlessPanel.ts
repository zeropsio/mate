/**
 * The side panel of work no Draft holds yet (the review's `making`): the dialog stands outside the
 * conversation, where the request's words and its Mate's turn cannot be read, so the conversation's
 * row hands it what it draws, and the panel draws that expanded (`DraftlessWorkSheet`). One
 * answer, two sizes.
 */
import { draftOfCopy, type MateWorkCopy } from "@t3tools/client-runtime/zerops";
import type {
  ProcessMate,
  ProcessReader,
  WorkProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import type { DraftlessName } from "@t3tools/client-runtime/zerops/work/workTitle";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useEffect } from "react";
import { create } from "zustand";

import { useDiffPanelStore } from "../../diffPanelStore";
import { useRightPanelStore } from "../../rightPanelStore";
import { useHqAppMateWork } from "../../zerops/useZeropsMateNextStep";
import type { QuotedRequestPictures } from "../zerops/process/QuotedRequest";
import type { CopyHeld } from "../zerops/review/CopyFilesFold";

/** What the conversation hands the side panel of one copy's work with no Draft yet. */
export interface DraftlessPanelRead {
  readonly name: DraftlessName<unknown>;
  /** A request's pictures, read from its Mate's own store, as its head quotes them. */
  readonly pictures?: QuotedRequestPictures | undefined;
  readonly mate: ProcessMate;
  /** Its card's moment while its Mate makes it; `null` once the Mate stopped with no Draft. */
  readonly process: WorkProcess | null;
  readonly reader: ProcessReader;
  /** The repository it changes, as its stops' tips name its application. */
  readonly app: string;
  readonly held: CopyHeld;
  /** Its Mate's copy and whose it is: where its Draft is looked for once its Mate opens one. */
  readonly copy: MateWorkCopy;
  readonly mateProjectId: string | undefined;
  readonly groupId: string | undefined;
  /** Opens the Code page beside its conversation, at what changed. */
  readonly onOpenCode: (() => void) | undefined;
  /** Asks the Mate to open a Draft of what it stopped on, as the conversation's own line does. */
  readonly onOpenDraft: () => void;
}

const usePanels = create<{ readonly shown: ReadonlyMap<string, DraftlessPanelRead> }>()(() => ({
  shown: new Map(),
}));

/**
 * The conversation's row hands each copy's side panel what it draws, by the panel's key. What it
 * handed last stays while the row is off screen: the panel finds its Draft by itself
 * (`draftOfCopy`).
 */
export function useDraftlessPanelFeed(
  reads: ReadonlyArray<readonly [string, DraftlessPanelRead]>,
): void {
  useEffect(() => {
    if (reads.length === 0) return;
    usePanels.setState((state) => ({ shown: new Map([...state.shown, ...reads]) }));
  }, [reads]);
}

/** What the conversation handed a side panel; `null` before it handed anything. */
export function useDraftlessPanel(key: string): DraftlessPanelRead | null {
  return usePanels((state) => state.shown.get(key) ?? null);
}

/**
 * The Draft that holds a panel's work, once its Mate opened one (`draftOfCopy` over HQ's lines of
 * the Mate's work): the change its sheet goes on as. None while no Draft holds it.
 */
export function useDraftOfPanel(read: DraftlessPanelRead | null): number | undefined {
  const lines = useHqAppMateWork(read?.groupId)[read?.mateProjectId ?? ""]?.work.lines;
  return read === null ? undefined : draftOfCopy(lines, read.copy);
}

/** Opens the Code page beside a conversation at What changed: what its Mate's copies hold now. */
export function openCodeChanges(conversation: ScopedThreadRef): void {
  useDiffPanelStore.getState().askChanges(conversation);
  useRightPanelStore.getState().openPlace(conversation, "changes");
}
