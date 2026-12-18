import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import draftHeadline, { draftHeadlineProject } from "../../design/draft-headline.flow";
import { stateElement } from "../../design/mount";
import { ASK_TO_CREATE_PROJECTS } from "@t3tools/client-runtime/zerops/hq";

// witness: apps/web/src/components/chat/DraftHeroHeadline.tsx | (questionNamesProject && onNewProject !== undefined)); → questionNamesProject);
it("MN359: A named project is plain text in the draft headline when New project is refused", () => {
  const named = renderToStaticMarkup(stateElement(draftHeadline, "named-cannot-create"));
  const offered = renderToStaticMarkup(stateElement(draftHeadline, "named-can-create"));
  const empty = renderToStaticMarkup(stateElement(draftHeadline, "no-project-cannot-create"));

  expect(named).toContain(`What should we build in ${draftHeadlineProject.name}?`);
  expect(named).not.toContain('aria-label="New project"');
  expect(named).not.toContain(ASK_TO_CREATE_PROJECTS);
  expect(offered).toContain('aria-label="New project"');
  expect(empty).toContain("Add a project");
  expect(empty).toContain(ASK_TO_CREATE_PROJECTS);
});
