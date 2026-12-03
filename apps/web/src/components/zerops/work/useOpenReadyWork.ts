import { useAtomValue } from "@effect/atom-react";
import { shownHqAppChangesAtom } from "@t3tools/client-runtime/data";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { homeOf, workState } from "@t3tools/client-runtime/zerops";
import type { OrchestrationLatestTurn, ScopedThreadRef } from "@t3tools/contracts";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { type RefObject, useLayoutEffect, useRef } from "react";

import { type ComposerThreadTarget, watchComposerDraftWords } from "~/composerDraftStore";
import {
  type WorkPageTarget,
  type WorkReference,
  useRightPanelStore,
  workPageWorkKey,
} from "~/rightPanelStore";
import type { TimelineEntry } from "~/session-logic";
import { changesLeftByTurnEntries, timelineEntryTurnId } from "../../chat/conversation.logic";
import type { ChatComposerHandle } from "../../chat/ChatComposer";
import { composerSendableWords } from "../../ChatView.logic";
import { WORK_TAB_OF_HOME } from "~/zerops/workPhase";

type WorkStanding = Pick<
  HqNavigationChange,
  "repo" | "number" | "standing" | "state" | "acceptedVersion"
>;

export function decideReadyWork(input: {
  readonly threadKey: string;
  readonly groupId: string;
  readonly result: { readonly threadKey: string; readonly changes: ReadonlyArray<WorkReference> };
  readonly standings: ReadonlyArray<WorkStanding>;
  readonly opened: ReadonlyArray<string>;
  readonly composing: boolean;
}): WorkPageTarget | "typing" | null {
  if (input.result.threadKey !== input.threadKey) return null;
  const ready = input.result.changes
    .map((work) =>
      input.standings.find(
        (change) => change.repo === work.repository && change.number === work.number,
      ),
    )
    .findLast((change) => change?.standing?.draft?.kind === "ready" && change.repo !== RECIPE_REPO);
  if (ready === undefined) return null;
  const work = { repository: ready.repo, number: ready.number };
  if (input.opened.includes(workPageWorkKey(input.groupId, work))) return null;
  if (input.composing) return "typing";
  const home = homeOf(workState({ kind: "change", change: ready, task: null }));
  return { groupId: input.groupId, tab: WORK_TAB_OF_HOME[home] ?? WORK_TAB_OF_HOME.working, work };
}

type Turn = Pick<OrchestrationLatestTurn, "turnId" | "state" | "completedAt">;

export function useOpenReadyWork({
  threadRef,
  resultThreadKey,
  groupId,
  latestTurn,
  timeline,
  composer,
  composerRef,
  draftTarget,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly resultThreadKey: string | null;
  readonly groupId: string | undefined;
  readonly latestTurn: Turn | null | undefined;
  readonly timeline: ReadonlyArray<TimelineEntry>;
  readonly composer: HTMLElement | null;
  readonly composerRef: RefObject<ChatComposerHandle | null>;
  readonly draftTarget: ComposerThreadTarget;
}) {
  const standings = useAtomValue(shownHqAppChangesAtom, (apps) =>
    groupId === undefined ? undefined : apps[groupId],
  );
  const visit = useRef<{ threadKey: string; firstTurn: Turn | null } | null>(null);

  useLayoutEffect(() => {
    const threadKey = scopedThreadKey(threadRef);
    if (visit.current?.threadKey !== threadKey) visit.current = null;
    if (latestTurn === undefined) return;
    // The first read can contain an old result, even if its activity and HQ arrive later.
    visit.current ??= { threadKey, firstTurn: latestTurn };
    const { firstTurn } = visit.current;
    if (
      latestTurn?.state !== "completed" ||
      (firstTurn?.turnId === latestTurn.turnId &&
        firstTurn.completedAt === latestTurn.completedAt) ||
      resultThreadKey === null ||
      groupId === undefined ||
      standings === undefined
    )
      return;

    const changes = changesLeftByTurnEntries(
      timeline.filter((entry) => timelineEntryTurnId(entry) === latestTurn.turnId),
    );
    if (changes.length === 0) return;
    const result = { threadKey: resultThreadKey, changes };

    const tryOpen = (focus: EventTarget | null, words?: string) => {
      const store = useRightPanelStore.getState();
      const decision = decideReadyWork({
        threadKey,
        groupId,
        result,
        standings,
        opened: store.openedWorkByThreadKey[threadKey] ?? [],
        composing:
          focus instanceof HTMLElement &&
          focus.isContentEditable &&
          composer?.contains(focus) === true &&
          composerSendableWords(words ?? composerRef.current?.readSnapshot().value ?? "") !== "",
      });
      if (decision === "typing") return false;
      if (decision !== null) store.openWork(threadRef, decision);
      return true;
    };

    if (tryOpen(document.activeElement) || composer === null) return;
    const onFocusOut = (event: FocusEvent) => {
      if (tryOpen(event.relatedTarget)) stop();
    };
    const stopWords = watchComposerDraftWords(draftTarget, (words) => {
      if (composerSendableWords(words) === "" && tryOpen(document.activeElement, words)) stop();
    });
    function stop() {
      stopWords();
      composer?.removeEventListener("focusout", onFocusOut);
    }
    composer.addEventListener("focusout", onFocusOut);
    return stop;
  }, [
    composer,
    composerRef,
    draftTarget,
    groupId,
    latestTurn,
    resultThreadKey,
    standings,
    threadRef,
    timeline,
  ]);
}
