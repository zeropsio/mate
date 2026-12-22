/**
 * *Put it live* with production's services set before it is created: the dialog as it is, the
 * picked answer the preset and the person's edits over it (`useProductionPlan`). A prototype
 * standing in for HQ's plan (Karel 12-21 14:07, #1545).
 */
import type { ComponentProps } from "react";

import type { PlanEdits, PlanService } from "~/zerops/productionPlan.logic";
import { useProductionPlan } from "~/zerops/useProductionPlan";

import { ProductionServices } from "./ProductionServices";
import { PutLiveConfirm } from "./PutLiveConfirm";

type ConfirmProps = ComponentProps<typeof PutLiveConfirm>;

export function PutLivePlanned({
  services,
  shape: first,
  edits,
  opened,
  shapes,
  mate,
  ...confirm
}: Omit<ConfirmProps, "shape" | "onShape" | "plan" | "creates"> & {
  readonly services: ReadonlyArray<PlanService>;
  readonly shape: NonNullable<ConfirmProps["shape"]>;
  readonly edits?: PlanEdits | undefined;
  readonly opened?: string | undefined;
  /** The person's own Mate here (`ProductionServices`). */
  readonly mate?: string | undefined;
}) {
  const held = useProductionPlan(services, first, edits, shapes);
  return (
    <PutLiveConfirm
      {...confirm}
      creates={services.map(({ hostname, kind }) => ({ hostname, kind }))}
      onShape={held.pick}
      plan={
        <ProductionServices
          disabled={confirm.sending}
          mate={mate}
          onEdit={held.edit}
          onReset={held.reset}
          opened={opened}
          plan={held.plan}
        />
      }
      shape={held.shape}
      shapes={held.shapes}
    />
  );
}
