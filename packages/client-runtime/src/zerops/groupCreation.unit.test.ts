import { expect, it } from "vite-plus/test";

import { resolveAddProjectVerb } from "./groupCreation.ts";
import { ASK_TO_CREATE_PROJECTS } from "./hq/refusals.ts";

// witness: packages/client-runtime/src/zerops/groupCreation.ts | input.offer.reason === "cannot_create_projects" → input.offer.reason === "not_project_admin"
it("ZV-ADD-PROJECT-WORDS: A member Zerops does not let create projects is refused New project in the words first run and Overview say it; breaks: the New project page names the refusal in other words than the door that led to it", () => {
  expect(
    [
      { kind: "refused", reason: "cannot_create_projects" } as const,
      { kind: "refused", reason: "not_structure_writer" } as const,
    ].map((offer) => resolveAddProjectVerb({ offer })),
  ).toEqual([
    { offered: false, reason: ASK_TO_CREATE_PROJECTS },
    { offered: false, reason: ASK_TO_CREATE_PROJECTS },
  ]);
});
