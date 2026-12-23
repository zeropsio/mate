/**
 * The mark after a Mate's name while a service its project came with never built: a red triangle, the
 * same in the menu, on its cards and in its header. It is no press: its row opens the Mate, whose
 * conversation says which service, why and the step (`servicesNotBuiltBannerItem`).
 */
import {
  mateServicesNotBuilt,
  type MateServiceNotBuilt,
} from "@t3tools/client-runtime/data/projections/mate";
import { serviceNotBuiltWords } from "@t3tools/client-runtime/zerops/serviceNotBuilt";
import { Atom } from "effect/reactivity";
import { TriangleAlertIcon } from "lucide-react";

import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

const NONE = Atom.make<ReadonlyArray<MateServiceNotBuilt>>([]);

/** The services of Mate `projectId`'s project that never built. */
export function useMateServicesNotBuilt(
  projectId: string | undefined,
): ReadonlyArray<MateServiceNotBuilt> {
  const orgId = useAccountOrgId();
  return useProjection(
    mateServicesNotBuilt,
    orgId === null || projectId === undefined ? null : { orgId, projectId },
    NONE,
  );
}

export function MateServicesNotBuiltMark({
  projectId,
}: {
  readonly projectId: string | undefined;
}) {
  return <ServicesNotBuiltMark services={useMateServicesNotBuilt(projectId)} />;
}

export function ServicesNotBuiltMark({
  services,
}: {
  readonly services: ReadonlyArray<MateServiceNotBuilt>;
}) {
  if (services.length === 0) return null;
  const words = services.map(serviceNotBuiltWords).join(" ");
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            aria-label={words}
            className="inline-flex shrink-0 items-center self-center text-status-failed-text"
            data-zerops-surface="mate-services-not-built"
            role="img"
          />
        }
      >
        <TriangleAlertIcon aria-hidden="true" className="size-3.5" />
      </TooltipTrigger>
      <TooltipPopup side="top">{words}</TooltipPopup>
    </Tooltip>
  );
}
