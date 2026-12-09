import { PlusIcon } from "lucide-react";
import { useId } from "react";
import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { type MenuEmptyOffer } from "./SidebarZeropsTree.logic";

/**
 * The menu's empty place, once its list is complete: one quiet line on the menu's own left edge,
 * where every other row starts, and the organization's New project under it, as its door answers.
 */
export function SidebarEmptyPlace({
  offer,
  onNewProject,
  className,
}: {
  readonly offer: MenuEmptyOffer;
  readonly onNewProject: (() => void) | undefined;
  readonly className: string | undefined;
}) {
  const whyId = useId();
  if (offer.kind === "nothing") return null;
  return (
    <div
      className={cn("flex flex-col items-start gap-1.5 px-2.5 py-2", className)}
      data-zerops-surface="sidebar-environments-empty"
    >
      <span className="text-caption text-sidebar-muted-foreground">No Mate yet</span>
      {offer.kind === "line" ? null : (
        <Button
          aria-describedby={offer.kind === "new-project-off" ? whyId : undefined}
          disabled={offer.kind === "new-project-off"}
          onClick={onNewProject}
          size="xs"
          variant="secondary"
        >
          <PlusIcon aria-hidden />
          New project
        </Button>
      )}
      {offer.kind === "new-project-off" ? (
        <p className="text-caption text-sidebar-muted-foreground" id={whyId}>
          {offer.why}
        </p>
      ) : null}
    </div>
  );
}
