/**
 * *Put live* with production's services set before it is created: the dialog as it is, the
 * picked answer the preset and the person's edits over it (`useProductionPlan`). A prototype
 * standing in for HQ's plan (Karel 12-21 14:07, #1545).
 */
import type { ComponentProps } from "react";

import { keptForGood, type PlanEdits, type PlanService } from "~/zerops/productionPlan.logic";
import { useProductionPlan } from "~/zerops/useProductionPlan";
import { usePublicParts } from "~/zerops/usePublicParts";

import { ProductionServices } from "./ProductionServices";
import { PutLiveConfirm } from "./PutLiveConfirm";

type ConfirmProps = ComponentProps<typeof PutLiveConfirm>;

export function PutLivePlanned({
  services,
  shape: first,
  edits,
  opened,
  shapes,
  reach,
  read,
  ...confirm
}: Omit<
  ConfirmProps,
  | "publicRow"
  | "unreached"
  | "shape"
  | "onShape"
  | "plan"
  | "creates"
  | "changed"
  | "kept"
  | "planOpen"
> & {
  readonly services: ReadonlyArray<PlanService>;
  readonly shape: NonNullable<ConfirmProps["shape"]>;
  readonly edits?: PlanEdits | undefined;
  readonly opened?: string | undefined;
  /** HQ's reading of who may reach each part, the person's switches over it; `opened` its row. */
  readonly reach?:
    | {
        readonly answered: Parameters<typeof usePublicParts>[0];
        readonly edits?: Parameters<typeof usePublicParts>[1];
        readonly opened?: boolean;
      }
    | undefined;
  /** `false` while it is not known whether there is anything to ask. */
  readonly read?: boolean | undefined;
}) {
  const held = useProductionPlan(services, first, edits, shapes, read);
  const { row, unreached } = usePublicParts(reach?.answered, reach?.edits);
  return (
    <PutLiveConfirm
      {...confirm}
      creates={services.map(({ hostname, kind }) => ({ hostname, kind }))}
      changed={held.plan.changed}
      kept={keptForGood(services)}
      onShape={held.pick}
      publicRow={row && { ...row, opened: reach?.opened ?? false }}
      unreached={unreached}
      plan={
        <ProductionServices
          disabled={confirm.sending}
          onEdit={held.edit}
          onReset={held.reset}
          opened={opened}
          plan={held.plan}
        />
      }
      planOpen={opened !== undefined}
      shape={held.shape}
      shapes={held.shapes}
    />
  );
}
