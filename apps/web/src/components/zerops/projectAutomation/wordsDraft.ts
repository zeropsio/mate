/**
 * The words a person types into a Board task's fields, kept by their task until they are saved or
 * cancelled: a closed panel, another task's Edit, a refusal and a late answer leave them be.
 */
import { useAtom } from "@effect/atom-react";
import type { TaskWriteAnswer } from "@t3tools/client-runtime/data";
import { Atom, type AtomRegistry } from "effect/reactivity";

import type { BoardRow, OpenedWords } from "./taskBoard.logic";

/** What is typed, and the task's words as its fields opened on them. */
export interface WordsDraft {
  readonly opened: OpenedWords;
  readonly title: string;
  readonly brief: string;
}

const draftOf = Atom.family((_task: string) =>
  Atom.make<WordsDraft | null>(null).pipe(Atom.keepAlive),
);

/** The draft of one task's words in this tab. */
export const wordsDraftOf = (orgId: string | null, taskId: string) =>
  draftOf(JSON.stringify([orgId, taskId]));

const fresh = ({ title, brief, wordsMark }: OpenedWords): WordsDraft => ({
  opened: { title, brief, wordsMark },
  title,
  brief: brief ?? "",
});

/** Whether the draft says other words than its fields opened on. */
const typed = ({ opened, title, brief }: WordsDraft) =>
  title !== opened.title || brief !== (opened.brief ?? "");

/** A task's words being typed: the draft kept of them, else the row's own. */
export function useKeptWords(
  draft: ReturnType<typeof wordsDraftOf>,
  row: Pick<BoardRow, "title" | "brief" | "wordsMark">,
) {
  const [kept, setKept] = useAtom(draft);
  return {
    kept,
    title: kept?.title ?? row.title,
    brief: kept?.brief ?? row.brief ?? "",
    /** Its fields open: on the words typed before, else on the row's own, which they follow until the person types. */
    open: () => {
      setKept((now) => (now && typed(now) ? now : null));
    },
    type: (next: { readonly title?: string; readonly brief?: string }) => {
      setKept((now) => ({ ...(now ?? fresh(row)), ...next }));
    },
    drop: () => {
      setKept(null);
    },
  };
}

/**
 * Sends a task's typed words with `send`. Once they are saved their fields close with `close`;
 * what was typed after they went stays, its fields open.
 */
export async function saveKeptWords(
  registry: AtomRegistry.AtomRegistry,
  draft: ReturnType<typeof wordsDraftOf>,
  send: () => Promise<TaskWriteAnswer> | undefined,
  close: () => void,
): Promise<void> {
  const sent = registry.get(draft);
  const answer = await send();
  if (answer?.kind !== "done" || registry.get(draft) !== sent) return;
  close();
  registry.set(draft, null);
}
