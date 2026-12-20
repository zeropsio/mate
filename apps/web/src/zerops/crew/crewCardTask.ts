/**
 * The Board task a crew card's Start is for (a `crew-run` or `crew-ask` fence the Mate drew): the
 * one its fence names, where that task was taken into the card's conversation, since only the Mate
 * knows which work is a task's, as it names one on a Draft; else the task of the chapter the card
 * stands in; else none. A card the Mate draws after the person's own message stands in no chapter,
 * so a crew asked in chat to do a taken task gets it only from the fence.
 */
import { useAtomValue } from "@effect/atom-react";
import { mateTakenTasksAtom } from "@t3tools/client-runtime/data";
import type { EnvironmentId } from "@t3tools/contracts";

/** The decision itself, over the tasks taken into the card's conversation (`taken`). */
export function crewCardTask(
  named: string | undefined,
  taken: ReadonlyArray<string>,
  chapter: { readonly taskId: string } | null,
): string | null {
  return named !== undefined && taken.includes(named) ? named : (chapter?.taskId ?? null);
}

/** `crewCardTask` for a card in conversation `conversationId` of the Mate in `environmentId`. */
export function useCrewCardTask(
  environmentId: EnvironmentId,
  conversationId: string,
  named: string | undefined,
  chapter: { readonly taskId: string } | null,
): string | null {
  const carried = useAtomValue(mateTakenTasksAtom(environmentId));
  return crewCardTask(
    named,
    carried.flatMap((taken) => (taken.conversationId === conversationId ? [taken.taskId] : [])),
    chapter,
  );
}
