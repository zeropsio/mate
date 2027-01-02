import type { ComponentProps } from "react";
import type { PlaceRowsRead } from "@t3tools/client-runtime/data/projections/place";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import { ArrowUpRightIcon } from "lucide-react";

import { Loading } from "~/components/ui/loading";
import { PageBody } from "~/components/ui/page";
import { Section } from "~/components/ui/section";
import { ProductionPageRemoval } from "~/components/zerops/ProductionRemoval";
import { ACCESS_TITLE, AccessHelp } from "~/components/zerops/project/projectHelp";
import { StageBuildSettings } from "~/components/zerops/stage/StageBuildSettings";
import { StageRemoval } from "~/components/zerops/stage/StageRemoval";
import { useStageRecord } from "~/zerops/useStageSettings";

import { PlaceAccessPeople } from "../access/AccessSection";
import { PageTop } from "../PageTop";
import { PageRow, PageRows } from "../pageRows";
import { PlacePageLink } from "../SettingsSubPage";
import { ToProject } from "./PlacePage";
import { placePageName, placeRowOf } from "./places.logic";

/**
 * A place's settings (`?sub=settings`): a Stage's *What it runs* and *After Merge*, who has access to
 * the place, changed as on the project's access page, then its project in Platform and its removal.
 * A Git Stage, which has no Zerops project, has only what removes it.
 */
export function PlaceSettingsPage({
  access,
  groupId,
  place,
  rows,
}: {
  readonly groupId: string;
  /** The place's key in the URL (`placeAnswers`), or its HQ environment's id. */
  readonly place: string;
  readonly rows: PlaceRowsRead;
  readonly access: ComponentProps<typeof PlaceAccessPeople>["reads"];
}) {
  const { row, page } = placeRowOf(rows.rows, place);
  const key = page ?? place;
  // A Zerops place's key is its project; a Git Stage's is HQ's, which reads no project.
  const projectId = row !== undefined && row.git === undefined ? key : undefined;
  // Another organization has its project now: only its removal is left here.
  const moved = row?.movedAway === true;
  const stage = useStageRecord(groupId, row?.kind === "stage" && !moved ? projectId : undefined);
  if (row === undefined && rows.read === "known") return <ToProject groupId={groupId} />;
  return (
    <PageBody data-place-settings="">
      <PageTop
        back={<PlacePageLink groupId={groupId} place={key} />}
        name={row === undefined ? undefined : placePageName(row.name, "settings")}
      />
      {row === undefined ? (
        <Loading count={3} label="Reading settings" shape="rows" />
      ) : (
        <>
          {stage === undefined ? null : <StageBuildSettings appId={groupId} stage={stage} />}
          {projectId === undefined || moved ? null : (
            <Section help={<AccessHelp />} title={ACCESS_TITLE}>
              <PlaceAccessPeople groupId={groupId} projectId={projectId} reads={access} />
            </Section>
          )}
          <PageRows>
            {projectId === undefined || moved ? null : (
              <PageRow
                end={
                  <ArrowUpRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
                }
                render={<a href={zeropsProjectUrl(projectId)} rel="noreferrer" target="_blank" />}
                title="Open in Platform"
              />
            )}
            {row.kind === "stage" && projectId !== undefined ? (
              <StageRemoval appId={groupId} name={row.name} projectId={projectId} />
            ) : row.kind === "production" ? (
              <ProductionPageRemoval appId={groupId} place={key} />
            ) : null}
          </PageRows>
        </>
      )}
    </PageBody>
  );
}
