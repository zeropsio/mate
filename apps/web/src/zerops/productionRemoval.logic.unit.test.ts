import { describe, expect, it } from "vite-plus/test";

import { productionRemovalSaid } from "./productionRemoval.logic.ts";

describe("productionRemovalSaid", () => {
  // witness: apps/web/src/zerops/productionRemoval.logic.ts |     name: production.project ?? "Production", →     name: "Production",
  it("CDS-PROD-REMOVE-SAID: Production's Remove asks its Zerops project's name typed and says whether that project goes with its data or stays serving, Stages and main staying; breaks: removing Production asks only the word Production, or hides that its project and data go", () => {
    const goes = productionRemovalSaid({ project: "shop-live", deleteProject: true });
    const stays = productionRemovalSaid({ project: "shop-live", deleteProject: false });
    expect([
      goes.name,
      goes.words.body,
      stays.words.body,
      productionRemovalSaid({ project: undefined, deleteProject: false }).name,
    ]).toEqual([
      "shop-live",
      "Its Zerops project shop-live goes from Zerops with its services and data, and what it serves goes offline at once. This can't be undone. Stages, the merged code and every change stay as they are.",
      "Its Zerops project shop-live stays in Zerops as it is and keeps serving; Mate stops releasing to it. Stages, the merged code and every change stay as they are.",
      "Production",
    ]);
  });

  // witness: apps/web/src/zerops/productionRemoval.logic.ts | if (production.movedAway === true) → if (production.movedAway === true && !production.deleteProject)
  it("CDS-PROD-REMOVE-MOVED: Removing a Production another organization has says nothing is deleted there, also where HQ made its project; breaks: the dialog says its Zerops project and data go", () => {
    const said = productionRemovalSaid({
      project: "shop-live",
      deleteProject: true,
      movedAway: true,
    });
    expect([said.name, said.line]).toEqual(["Production", "It goes from this organization only"]);
    expect(said.words.body).toContain(
      "Nothing is deleted in the organization that has the project now.",
    );
    expect(said.words.body).not.toContain("goes from Zerops");
  });
});
