import { expect, it } from "vite-plus/test";

import { addedMateBirth } from "./mateBirths.logic";
import { NEW_STAGE_DRAFT, stageStartOf } from "./stage.logic";

const birthOf = (kind: "mate" | "devstage", draft = NEW_STAGE_DRAFT) =>
  addedMateBirth({
    groupId: "app-1",
    role: kind === "mate" ? "dev" : "stage",
    kind,
    choice: {
      withAgent: true,
      recipe: { kind: "none" },
      stage: stageStartOf({ ...draft, name: "Client demo" }),
    },
    projectName: "Almanac - Client demo",
    displayName: "Client demo",
    agents: ["claude-code"],
    userRoles: [],
  });

// witness: apps/web/src/zerops/mateBirths.logic.ts |           ? { source: choice.stage.source ?? {}, afterMerge: choice.stage.afterMerge } →           ? {}
it("CDS-STAGE-OWN-MATE: a Stage given its own Mate is born as a stage placement carrying the source and rule its sheet chose ({} for main, the branch otherwise), and a dev Mate carries neither; breaks: the checked box makes a Stage HQ builds from main only manually, whatever was chosen", () => {
  expect(birthOf("devstage").intent.placement).toEqual({
    role: "stage",
    name: "Client demo",
    chief: false,
    source: {},
    afterMerge: "every-push",
  });
  expect(
    birthOf("devstage", { ...NEW_STAGE_DRAFT, source: "branch", branch: "release", rule: "manual" })
      .intent.placement,
  ).toMatchObject({ role: "stage", source: { branch: "release" }, afterMerge: "manual" });
  expect(birthOf("mate").intent.placement).toEqual({
    role: "dev",
    name: "Client demo",
    chief: false,
  });
});
