/**
 * A Mate's services: what its own Zerops project runs, each service's use and its cost over the
 * last 30 days. One list behind two doors: Mate settings › Services and the Services tab beside the
 * Mate's conversation, so the two never read apart.
 */
import type { EnvironmentId } from "@t3tools/contracts";

import { Card } from "~/components/ui/card";
import { Loading } from "~/components/ui/loading";
import { useZeropsEnvironmentProject } from "~/zerops/useZeropsEnvironmentProject";

import { usePlaceFacts } from "../places/PlacePage";
import { PlaceServiceList } from "../places/PlaceServiceList";
import { bandServiceRows, type BandServiceRow } from "../places/places.logic";

/** A Mate's services as its list draws them; none while its project's services are not read. */
export interface MateServicesView {
  readonly rows: ReadonlyArray<BandServiceRow>;
  /** The project's last 30 days, in whole cents; none where billing named none. */
  readonly cents: number | undefined;
}

/** The list's rows of a Mate's own Zerops project, read while a surface draws them. */
export function useMateServices(projectId: string | undefined): MateServicesView | undefined {
  const facts = usePlaceFacts(projectId);
  return facts.resources === undefined
    ? undefined
    : {
        rows: bandServiceRows(facts.resources, facts.spend),
        cents: facts.spend.kind === "read" ? facts.spend.totalCents : undefined,
      };
}

/** The list itself, as wide as its box: its own columns, as on a place's page. */
export function MateServiceList({ services }: { readonly services: MateServicesView }) {
  return (
    <div className="@container/places min-w-0">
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
