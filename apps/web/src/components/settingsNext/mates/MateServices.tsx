/**
 * A Mate's services: what its own Zerops project runs, each service's use and its cost over the
 * last 30 days. One list behind two doors: Mate settings › Services and the Services tab beside the
 * Mate's conversation, so the two never read apart.
 */
import type { EnvironmentId } from "@t3tools/contracts";

import { Card } from "~/components/ui/card";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import { PlatformLink } from "~/components/zerops/primitives/PlatformLink";
import {
  mateMainPreviewHosts,
  matePage,
  type MatePageFacts,
} from "@t3tools/client-runtime/data/projections/mate";
import { mateServices, type MateService } from "@t3tools/client-runtime/data/projections/place";
import type { MainPreviewHost } from "@t3tools/client-runtime/zerops/changeSites";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import { Atom } from "effect/reactivity";
import { useAccountDataOptional, useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useMateRow } from "~/zerops/useMateRow";
import { useZeropsEnvironmentProject } from "~/zerops/useZeropsEnvironmentProject";

import { usePlaceFacts } from "../places/PlacePage";
import { PlaceServiceList } from "../places/PlaceServiceList";
import { bandServiceRows, type BandServiceRow } from "../places/places.logic";
import { mateServiceLines } from "./mateServices.logic";

const NO_MAIN_PREVIEW = Atom.make<ReadonlyArray<MainPreviewHost> | undefined>(undefined);
const NO_PAGE = Atom.make<MatePageFacts>({ version: undefined });
const NO_ROLES = Atom.make<ReadonlyArray<MateService> | undefined>(undefined);

/** A Mate's services as its list draws them; none while its project's services are not read. */
export interface MateServicesView {
  readonly rows: ReadonlyArray<BandServiceRow>;
  /** The project's last 30 days, in whole cents; none where billing named none. */
  readonly cents: number | undefined;
  /** The Mate's name, as the list's head says whose project they live in. */
  readonly mate: string;
  /** The Mate's project on Zerops, where these services live. */
  readonly projectUrl: string;
}

/**
 * The list's rows of a Mate's own Zerops project, read while a surface draws them, each named by
 * what it is for the Mate (`mateServiceLines`): its name and version, its main's previews.
 */
export function useMateServices(projectId: string | undefined): MateServicesView | undefined {
  const facts = usePlaceFacts(projectId);
  const orgId = useAccountOrgId();
  const { name } = useMateRow(projectId);
  const key = orgId === null || projectId === undefined ? null : { orgId, projectId };
  const { version } = useProjection(matePage, key, NO_PAGE);
  const viewer = useAccountDataOptional()?.viewer;
  const roles = useProjection(mateServices, key === null ? null : { ...key, viewer }, NO_ROLES);
  const mainPreview = useProjection(mateMainPreviewHosts, projectId ?? null, NO_MAIN_PREVIEW);
  return facts.resources === undefined || projectId === undefined
    ? undefined
    : {
        rows: mateServiceLines(bandServiceRows(facts.resources, facts.spend), {
          mate: name,
          version,
          mainPreview,
          roles,
        }),
        cents: facts.spend.kind === "read" ? facts.spend.totalCents : undefined,
        mate: name,
        projectUrl: zeropsProjectUrl(projectId),
      };
}

/**
 * The list itself, as wide as its box: its own columns, as on a place's page, under one head row
 * naming the Mate's own Zerops project (and its last 30 days where billing reads them) with the
 * link that opens it there, the platform's Z, at the row's end. Each row opens its own service.
 */
export function MateServiceList({ services }: { readonly services: MateServicesView }) {
  return (
    <div className="@container/places flex min-w-0 flex-col gap-2">
      <div
        className="flex min-w-0 items-center justify-between gap-3 ps-1"
        data-mate-services-head=""
      >
        <Text className="min-w-0" render={<p />} variant="meta">
          {services.cents === undefined
            ? `${services.mate}'s Zerops project`
            : `${services.mate}'s Zerops project, last 30 days`}
        </Text>
        <PlatformLink href={services.projectUrl} marked />
      </div>
      <Card size="rows">
        <PlaceServiceList rows={services.rows} totalCents={services.cents} />
      </Card>
    </div>
  );
}

/** The Services tab beside a Mate's conversation: its own project's list, read while it is open. */
export function MateServicesPanel({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const project = useZeropsEnvironmentProject(environmentId);
  const services = useMateServices(project?.projectId);
  return (
    <div className="min-w-0 p-3" data-mate-services-panel="">
      {services === undefined ? (
        <Loading label="Reading services" shape="lines" />
      ) : (
        <MateServiceList services={services} />
      )}
    </div>
  );
}
