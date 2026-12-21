/**
 * Production's plan as the *Put it live* dialog holds it while a person sets it: the picked answer
 * and the edits over it (`productionPlan`), kept across a change of answer. A prototype standing in
 * for HQ's plan (Karel 12-21 14:07, #1545).
 */
import { useState } from "react";
import type { PutLiveShapeChoice } from "./putLive.logic";

type ProductionShape = PutLiveShapeChoice["shape"];

import {
  editPlan,
  productionPlan,
  type PlanEdits,
  type PlanService,
  type ProductionPlan,
  type ServiceSettings,
} from "./productionPlan.logic";

export interface ProductionPlanState {
  readonly shape: ProductionShape;
  readonly plan: ProductionPlan;
  readonly pick: (shape: ProductionShape) => void;
  readonly edit: (hostname: string, change: Partial<ServiceSettings>) => void;
  readonly reset: () => void;
}

export function useProductionPlan(
  services: ReadonlyArray<PlanService>,
  first: ProductionShape,
  firstEdits: PlanEdits = {},
): ProductionPlanState {
  const [shape, pick] = useState<ProductionShape>(first);
  const [edits, setEdits] = useState<PlanEdits>(firstEdits);
  return {
    shape,
    plan: productionPlan(services, shape, edits),
    pick,
    edit: (hostname, change) => {
      const service = services.find((each) => each.hostname === hostname);
      if (service !== undefined) setEdits((now) => editPlan(now, service, shape, change));
    },
    reset: () => setEdits({}),
  };
}
