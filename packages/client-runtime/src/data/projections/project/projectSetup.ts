/**
 * The setups HQ runs on an application: each Stage's or Production's own creation
 * (`environment`, from its `places`), side by side, and its deploy key's set-up (`deploy_key`), as
 * HQ's navigation shows them to every device. The one home of `project.setup`.
 *
 * @module data/projections/project/projectSetup
 */
import type { HqOperation } from "../../../zerops/hq/client.ts";
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import type { HqAppKey } from "../hqAppDetail.ts";
import { hqNavigation } from "../hqNavigation.ts";
import { deployKeyOperation, placeCreations } from "../placeOperations.ts";

const NONE: ReadonlyArray<HqOperation> = [];

/**
 * Facts `project.setup` · Which Stage, Production or deploy key setups does HQ run on this
 * application, each its own? · Demand: the setup cards (key: the organization and the application).
 */
export const setupOfProject = {
  name: "projectSetup",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { orgId, appId }) => {
    const app = read.derived(hqNavigation, orgId).structure?.apps.find(({ id }) => id === appId);
    const creations = placeCreations(app).flatMap(({ operation }) =>
      operation.kind === "environment" ? [operation] : [],
    );
    const key = deployKeyOperation(app);
    const setups = key === undefined ? creations : [...creations, key];
    return setups.length === 0 ? NONE : setups;
  },
  equals: sameValue,
} satisfies Projection<HqAppKey, ReadonlyArray<HqOperation>>;
