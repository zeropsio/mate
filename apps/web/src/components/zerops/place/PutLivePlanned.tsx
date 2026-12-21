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
  ...confirm
}: Omit<ConfirmProps, "shape" | "onShape" | "plan" | "creates"> & {
  readonly services: ReadonlyArray<PlanService>;
  readonly shape: NonNullable<ConfirmProps["shape"]>;
  readonly edits?: PlanEdits | undefined;
  readonly opened?: string | undefined;
}) {
  const held = useProductionPlan(services, first, edits);
  return (
    <PutLiveConfirm
      {...confirm}
      creates={[]}
      onShape={held.pick}
      plan={
        <ProductionServices
          disabled={confirm.sending}
          onEdit={held.edit}
          onReset={held.reset}
          opened={opened}
          plan={held.plan}
        />
      }
      shape={held.shape}
      shapes={shapes?.map((choice) =>
        choice.shape === held.shape && held.plan.edited !== undefined
          ? { ...choice, figures: held.plan.edited }
          : choice,
      )}
    />
  );
}
