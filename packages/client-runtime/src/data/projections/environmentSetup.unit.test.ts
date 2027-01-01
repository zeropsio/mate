import { expect, it } from "vite-plus/test";

import { UNREAD_PRESS } from "../../zerops/hq/projectPress.ts";
import { finishOffer } from "./environmentSetup.ts";

const productionTaken = { act: "create_production", not: "slot_taken", line: "It has one." };

// witness: packages/client-runtime/src/data/projections/environmentSetup.ts | entry.tier === "stage" ? "add_stage" : "create_production" → "create_production"
it("PJ-WEB-FINISH: Finish asks for the act it starts: the key of a place HQ holds, else that tier's own creation; breaks: a Stage without its key cannot be finished because Production already stands", () => {
  const app = { may: [{ act: "add_stage" }, productionTaken] };
  const allowed = { kind: "allowed" } as const;
  const refused = { kind: "refused", reason: "not_project_admin" } as const;
  const finish = (
    entry: { tier: "stage" | "production"; registered: boolean; environmentName?: string },
    environment?: Parameters<typeof finishOffer>[0]["environment"],
    project: Parameters<typeof finishOffer>[0]["project"] = allowed,
  ) => finishOffer({ entry, app, environment, project });
  const held = { registered: true, environmentName: "stage" };
  expect(finish({ tier: "stage", ...held }, { may: [{ act: "deploy_key" }] }, refused)).toEqual({
    finish: true,
  });
  expect(finish({ tier: "stage", registered: false })).toEqual({ finish: true });
  expect(finish({ tier: "stage", registered: false }, undefined, refused)).toEqual({
    finish: false,
  });
  expect(finish({ tier: "production", registered: false })).toEqual({
    finish: true,
    held: "It has one.",
  });
  const may = [{ act: "deploy_key", not: "not_project_admin", line: "Not yours." }];
  expect(finish({ tier: "stage", ...held }, { may })).toEqual({ finish: false });
  expect(finish({ tier: "stage", ...held })).toEqual({ finish: true, held: UNREAD_PRESS.why });
});
