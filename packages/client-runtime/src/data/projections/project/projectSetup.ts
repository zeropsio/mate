/**
 * The setup HQ runs on an application: a Stage or a Production added (`environment`), or its
 * deploy key set up (`deploy_key`), as HQ's navigation shows it to every device. The one home of
 * `project.setup`.
 *
 * @module data/projections/project/projectSetup
 */
import type { HqOperation } from "../../../zerops/hq/client.ts";
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import type { HqAppKey } from "../hqAppDetail.ts";
import { hqNavigation } from "../hqNavigation.ts";

const SETUP_KINDS: ReadonlySet<string> = new Set(["environment", "deploy_key"]);

/**
 * Facts `project.setup` · Which Stage, Production or deploy key setup does HQ run on this
 * application? · Demand: a setup card (key: the organization and the application).
 */
export const setupOfProject = {
  name: "projectSetup",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { orgId, appId }) => {
    const app = read.derived(hqNavigation, orgId).structure?.apps.find(({ id }) => id === appId);
    return app?.operation !== undefined && SETUP_KINDS.has(app.operation.kind)
      ? app.operation
      : null;
  },
  equals: sameValue,
} satisfies Projection<HqAppKey, HqOperation | null>;
