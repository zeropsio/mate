import type { FlowPullRequest } from "../projectFlow.ts";

type TaskLink = { readonly id: string; readonly changeKeys?: ReadonlyArray<string> | undefined };
type ChangeLink = Pick<FlowPullRequest, "number"> & {
  readonly task?: { readonly id: string } | undefined;
};

export type Work<Task, Change> =
  | { readonly kind: "task"; readonly task: Task }
  | { readonly kind: "change"; readonly task: Task | null; readonly change: Change };

/** A change by its number in the application, as a task's `changeKeys` name it. */
const workChangeKey = ({ number }: Pick<ChangeLink, "number">) => `#${String(number)}`;

/** A change carries its brief. Each task with no change in the read supplies its own work. */
export function works<Task extends TaskLink, Change extends ChangeLink>(input: {
  readonly tasks: ReadonlyArray<Task>;
  readonly changes: ReadonlyArray<Change>;
  /** When a surface keeps a linked task in its own phase or outcome. */
  readonly joins?: (task: Task, change: Change) => boolean;
}): ReadonlyArray<Work<Task, Change>> {
  const tasksById = new Map<string, Task>();
  const tasksByChange = new Map<string, Task>();
  for (const task of input.tasks) {
    tasksById.set(task.id, task);
    for (const key of task.changeKeys ?? []) tasksByChange.set(key, task);
  }
  const represented = new Set<string>();
  const list: Work<Task, Change>[] = input.changes.map((change) => {
    const task = tasksById.get(change.task?.id ?? "") ?? tasksByChange.get(workChangeKey(change));
    if (task === undefined || input.joins?.(task, change) === false)
      return { kind: "change", change, task: null };
    represented.add(task.id);
    return { kind: "change", change, task };
  });
  for (const task of input.tasks) {
    if (!represented.has(task.id)) list.push({ kind: "task", task });
  }
  return list;
}
