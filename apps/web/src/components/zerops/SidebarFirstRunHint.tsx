import { MATE_SHAPE_OF_TINT, type MateTintId } from "@t3tools/shared/brand";

import { Card } from "../ui/card";
import { Dot } from "../ui/dot";
import { EmptyState } from "../ui/empty";
import { Separator } from "../ui/separator";
import { MateFace } from "./primitives";

/**
 * The menu at an account's first run (`useAccountFirstRun`): nothing to list yet, said in the
 * middle of the empty menu as an empty place says it (`EmptyState`): its drawing, its name, one
 * line of what will stand there. The press that fills it is the page's own, beside it, so the
 * menu offers none of its own.
 */
export function SidebarFirstRunHint() {
  return (
    <EmptyState
      data-zerops-surface="sidebar-first-run"
      level={2}
      mark={<ProjectsDrawing />}
      title="No projects yet"
    >
      Each project you start stands here, with its own Mate.
    </EmptyState>
  );
}

/** One card of the drawing: a project as the menu will hold it, its Mate's face on it. */
function ProjectCard({
  tint,
  asleep,
  className,
}: {
  readonly tint: MateTintId;
  readonly asleep: boolean;
  readonly className: string;
}) {
  return (
    <Card className={className}>
      <span className="flex flex-1 flex-col items-center justify-center gap-3">
        <MateFace
          shape={MATE_SHAPE_OF_TINT[tint]}
          size={asleep ? 32 : 44}
          state={asleep ? "sleep" : "idle"}
          tint={tint}
        />
        {asleep ? null : (
          // The shape every project takes: its Mate (here), then Stage and Production, not yet.
          <span className="flex w-16 items-center gap-1">
            <Dot size="sm" tone="neutral" />
            <Separator className="flex-1" />
            <Dot hollow size="sm" tone="neutral" />
            <Separator className="flex-1" />
            <Dot hollow size="sm" tone="neutral" />
          </span>
        )}
      </span>
    </Card>
  );
}

/**
 * What a first run's menu will hold, drawn: three projects' cards fanned out, their Mates asleep
 * behind the one awake in front. Mate's own faces and the kit's cards, so it reads as the product
 * in both themes; a picture, so it says nothing to a screen reader the words beside it do not.
 */
function ProjectsDrawing() {
  return (
    <span aria-hidden="true" className="relative block h-32 w-60">
      <ProjectCard asleep className="absolute top-5 left-2 h-24 w-20 -rotate-12" tint="sky" />
      <ProjectCard asleep className="absolute top-5 right-2 h-24 w-20 rotate-12" tint="coral" />
      <ProjectCard
        asleep={false}
        className="absolute top-1 left-1/2 h-28 w-24 -translate-x-1/2"
        tint="olive"
      />
    </span>
  );
}
