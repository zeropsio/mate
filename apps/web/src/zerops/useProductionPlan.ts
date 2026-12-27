/**
 * Production's plan as the *Put live* dialog holds it while a person sets it: the picked answer
 * and the edits over it (`productionPlan`), kept across a change of answer. The design page's
 * stand-in for the put-live sheet's own hold (`usePutLiveSheet`).
 */
import { useState } from "react";
import type { PutLiveShapeChoice } from "./putLive.logic";

type ProductionShape = PutLiveShapeChoice["shape"];

import {
  answersKnown,
  editPlan,
  productionPlan,
  shapesSaying,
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
  /** The answers with what each costs, the picked one saying what the person changed of it. */
  readonly shapes: ReadonlyArray<PutLiveShapeChoice> | undefined;
}

export function useProductionPlan(
  services: ReadonlyArray<PlanService>,
  first: ProductionShape,
  firstEdits: PlanEdits = {},
  shapes?: ReadonlyArray<PutLiveShapeChoice>,
  /** HQ's review answered, or could not (`answersRead`). */
  read = true,
): ProductionPlanState {
  const [shape, pick] = useState<ProductionShape>(first);
  const [edits, setEdits] = useState<PlanEdits>(firstEdits);
  const plan = productionPlan(services, shape, edits);
  return {
    shape,
    plan,
    shapes: shapesSaying(shapes, services, edits, answersKnown("unknown", read, services)),
    pick,
    edit: (hostname, change) => {
      const service = services.find((each) => each.hostname === hostname);
      if (service !== undefined) setEdits((now) => editPlan(now, service, shape, change));
    },
    reset: () => setEdits({}),
  };
}
