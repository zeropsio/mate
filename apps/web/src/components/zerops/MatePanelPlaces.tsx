/**
 * The project a Mate works in, at the top of its Code page. The card links to the project's page
 * and each place opens its own page.
 *
 * The Code surface reads the project with `useMatePanelProject`.
 */
import type { GroupFlow } from "@t3tools/client-runtime/zerops";
import { ChevronRightIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { Button } from "~/components/ui/button";
import { panelPlaces, possessive } from "./MatePanelPlaces.logic";
import type { PlaceLine as PlaceLineModel } from "./projects/projectCard.logic";
import { NextRelease, type NextReleaseInput } from "./system/NextRelease";
import { PlaceLine } from "./system/PlaceLine";
import { SectionAction } from "./system/SectionAction";
import { Card } from "~/components/ui/card";
import { Text } from "~/components/ui/text";

/**
 * The Code page's column takes the panel's full width, including when maximized, so it aligns
 * with the files below it.
 */
export function MatePanelColumn({ children, ...props }: Omit<ComponentProps<"div">, "className">) {
  return (
    <div className="flex w-full min-w-0 flex-col gap-7 px-4 pt-4" {...props}>
      {children}
    </div>
  );
}

/** The Mate's project, as a panel is handed it. */
export interface MatePanelProject {
  /** Its application in HQ, which is its group: a place's name opens the place under it. */
  readonly groupId: string;
  /** What a person calls the project (its application's name). */
  readonly name: string;
  /** Its places, the pages' own lines (`useApplicationPlaces`): none while they are read. */
  readonly places: ReadonlyArray<PlaceLineModel>;
  /** What goes to production next (`NextRelease`); `null` while nothing waits or it is read. */
  readonly next: NextReleaseInput | null;
  /** Its flow as the overview's row holds it, which the Code page's line reads; none while unread. */
  readonly groupFlow?: GroupFlow | undefined;
  readonly onOpenProject: () => void;
}

/** The project's places, one compact line each. Lines hold their height while they are read. */
function MatePlaces({ project }: { readonly project: MatePanelProject }) {
  // Production is always said once read: no line at all is a read still out.
  if (project.places.length === 0)
    return (
      <div aria-hidden="true" className="grid" data-zerops-surface="panel-places-held">
        <div className="h-7" />
        <div className="h-7" />
      </div>
    );
  return (
    <div className="grid min-w-0 gap-1" data-zerops-surface="panel-places">
      {panelPlaces(project.places).map((line) => (
        <PlaceLine
          density="compact"
          groupId={project.groupId}
          key={`${line.kind}:${line.projectId ?? line.name}`}
          line={line}
        />
      ))}
    </div>
  );
}

/**
 * The project a Mate works in, atop its Code page: a small overview card — whose
 * project and its name with the way to its page; its places, one compact line each (production
 * with its version and address, a stage or that there is none); and what goes to production next,
 * with *Review release* where one waits. A project nothing went live in yet says so in one line,
 * with the way to put it live.
 */
export function MateProjectCard({
  project,
  mateName,
}: {
  readonly project: MatePanelProject;
  /** The Mate whose panel it is, for "Dana's project"; undefined while it is not known. */
  readonly mateName: string | undefined;
}) {
  const production = project.places.find((line) => line.kind === "production");
  const notLive =
    project.places.length > 0 && (production === undefined || production.nothingDeployed === true);
  return (
    <Card
      aria-label={`${project.name}, ${mateName === undefined ? "this Mate" : possessive(mateName, "project")}`}
      className="min-w-0 overflow-hidden"
      data-zerops-surface="panel-project"
      render={<section />}
    >
      <div className="flex min-w-0 items-center justify-between gap-3 px-4 pt-3.5 pb-1.5">
        <span className="flex min-w-0 flex-col gap-0.5">
          <Text variant="note">
            {mateName === undefined ? "This Mate's project" : possessive(mateName, "project")}
          </Text>
          <Text truncate variant="headline">
            {project.name}
          </Text>
        </span>
        <SectionAction onClick={project.onOpenProject}>
          Open project
          <ChevronRightIcon aria-hidden="true" />
        </SectionAction>
      </div>
      {notLive ? (
        <div
          className="flex min-w-0 items-center justify-between gap-3 px-4 pt-1 pb-3.5"
          data-zerops-surface="panel-not-live"
        >
          <Text variant="description">Not live yet</Text>
          <Button onClick={project.onOpenProject} size="sm" variant="secondary">
            Put it live
          </Button>
        </div>
      ) : (
        <div className="px-4 pt-1 pb-3">
          <MatePlaces project={project} />
        </div>
      )}
      {notLive || project.next === null ? null : (
        <div className="px-3 pb-3" data-zerops-surface="panel-next-release">
          <NextRelease density="line" {...project.next} />
        </div>
      )}
    </Card>
  );
}
