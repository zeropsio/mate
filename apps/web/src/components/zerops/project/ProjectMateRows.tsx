/**
 * A project's Mates as its pages draw them, one row each: a listed Mate through the overview's own
 * row (`renderMate`, as a `ProjectMateRow`), a Mate being made as its birth says it (`ComingMate`).
 * The project page's Mates and its Automation, and the Automation page's Mates, draw these rows.
 */
import { Fragment, useMemo, type ReactNode } from "react";

import { PageRow, PageRows, RowOpens } from "~/components/settingsNext/pageRows";
import { Loading } from "~/components/ui/loading";
import { cn } from "~/lib/utils";
import { comingKeyOf } from "~/zerops/projectsInventory";

import { ComingMateFace, drawn, matesOf, type FlowMateEntry } from "../projects/flowSteps";
import { comingMateLine } from "../projects/projectsView.logic";
import type {
  ComingBirthRow,
  ProjectPageSlot,
  ProjectsFlowGroup,
  ZeropsProjectsFlowProps,
} from "../projects/ZeropsProjectsFlow";
import { ZeropsProjectsContent } from "../ZeropsProjectsPage";
import { ProjectMateRow } from "./ProjectMateRow";

/** One Mate's row on a project's page: listed, or still being made. */
export function projectMateRow<T>(
  entry: ProjectsFlowGroup<T>,
  props: ZeropsProjectsFlowProps<T>,
  mate: FlowMateEntry<T>,
): ReactNode {
  return mate.kind === "coming" ? (
    <ComingMate
      birth={props.renderComingBirth?.(mate.mate.projectId)}
      key={comingKeyOf(entry.group, mate.mate.projectId)}
      mate={mate}
    />
  ) : (
    <Fragment key={props.getKey(mate.item)}>
      {props.renderMate(mate.item, { layout: "page-row", row: ProjectMateRow })}
    </Fragment>
  );
}

/**
 * The project's automated Mates' rows on a page of their own, one still being made included, in
 * the flow's order, on one card: the overview's own rows, as the project page draws them
 * (`ProjectPageSlot`), their room held while the flow is read. `keys`: the automated Mates HQ
 * lists, by project, or by their birth's key before they have one.
 */
export function AutomatedMatesCard({
  groupId,
  keys,
  label,
}: {
  readonly groupId: string;
  readonly keys: ReadonlySet<string>;
  readonly label: string;
}) {
  const project = useMemo(
    (): Omit<ProjectPageSlot, "addMateWhy"> => ({
      groupId,
      render: ({ entry, props }) => (
        <PageRows aria-label={label}>
          {matesOf(entry)
            .filter(({ mate }) => keys.has(mate.projectId))
            .map((mate) => projectMateRow(entry, props, mate))}
        </PageRows>
      ),
      unread: () => <Loading count={keys.size} label={label} shape="rows" />,
    }),
    [groupId, keys, label],
  );
  return <ZeropsProjectsContent project={project} search={NO_SEARCH} />;
}

const NO_SEARCH = {};

/** A Mate being created: waking, named, how far its birth has got; its row opens the birth's page. */
function ComingMate<T>({
  mate,
  birth,
}: {
  readonly mate: Extract<FlowMateEntry<T>, { kind: "coming" }>;
  readonly birth: ComingBirthRow | undefined;
}) {
  const stopped = birth?.stopped ?? false;
  const line = birth?.line ?? comingMateLine(mate.coming);
  return (
    // Under way it is busy; stopped, nothing is coming until someone continues it.
    <div aria-busy={stopped ? undefined : true} data-zerops-surface="mate-coming">
      <PageRow
        end={
          <>
            {drawn(birth?.menu) ? birth?.menu : null}
            {birth?.onOpen === undefined ? null : <RowOpens />}
          </>
        }
        lead={
          <span className="relative flex size-8 items-center justify-center">
            <ComingMateFace coming={mate.coming} size={40} />
          </span>
        }
        line={<span className={cn(stopped && "text-status-attention-text")}>{line}</span>}
        onPress={birth?.onOpen}
        title={mate.mate.name}
      />
    </div>
  );
}
