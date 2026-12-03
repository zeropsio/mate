import type { EnvironmentSlotRow } from "@t3tools/client-runtime/zerops/groupEnvironments";
import { AddressesSheetHost } from "~/components/zerops/addresses/AddressesSheetContainer";
import { ZeropsGroupDetailPage } from "~/components/zerops/ProjectPage";

import { defineFlow } from "./mount";
import { projectPageFixtures, type ProjectPageProps } from "./project-page.fixtures";
import states from "./project-page.states";

export default defineFlow<
  (typeof states.states)[number],
  ProjectPageProps,
  EnvironmentSlotRow["kind"] | "undeclared" | "unread" | "undrawn" | "no-access"
>(states, {
  view: (props) => (
    <>
      <ZeropsGroupDetailPage {...props} />
      <AddressesSheetHost />
    </>
  ),
  frame: "page",
  states: projectPageFixtures,
});
