import { PlusIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { PanelBar } from "~/components/ui/panel-bar";

import { NewBoardTaskView, useNewBoardTask } from "../projectAutomation/NewBoardTask";

/** The pinned foot of Working on. Its draft stays with this Work page across tab changes. */
export function WorkNewTask({
  appId,
  active,
  defaultOpen,
}: {
  readonly appId: string;
  readonly active: boolean;
  readonly defaultOpen: boolean;
}) {
  const task = useNewBoardTask(appId, defaultOpen);
  if (!active || !task.offered) return null;

  return (
    <>
      {task.open ? (
        <div
          className="min-h-0 overflow-y-auto border-t border-rule"
          data-slot="work-new-task-form"
        >
          <NewBoardTaskView {...task.form} inline />
        </div>
      ) : (
        <PanelBar className="justify-end" data-slot="work-new-task-bar" edge="top">
          <Button onClick={task.show} size="sm" variant="secondary">
            <PlusIcon aria-hidden="true" />
            New task
          </Button>
        </PanelBar>
      )}
      <span aria-live="polite" className="sr-only">
        {task.said}
      </span>
    </>
  );
}
