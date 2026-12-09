import type { ProjectAccessRead } from "@t3tools/client-runtime/data/projections/project";
import type { ComponentProps } from "react";

import { AccessView } from "~/components/settingsNext/access/AccessView";
import { Page } from "~/components/ui/page";

import { defineFlow } from "./mount";
import {
  accessDeveloper,
  accessEmpty,
  accessHarbor,
  accessOwner,
  accessPartial,
  accessReading,
  accessRecovery,
  accessUnreadable,
} from "./project-access.fixtures";
import states from "./project-access.states";

type Props = ComponentProps<typeof AccessView>;

export default defineFlow<
  (typeof states.states)[number],
  Props,
  ProjectAccessRead["people"]["kind"]
>(states, {
  view: (props) => (
    <Page>
      <AccessView {...props} />
    </Page>
  ),
  frame: "page",
  states: {
    "mateweb-access": accessOwner,
    "mateweb-developer-access": accessDeveloper,
    "harbor-requests": accessHarbor,
    reading: accessReading,
    partial: accessPartial,
    unreadable: accessUnreadable,
    empty: accessEmpty,
    recovery: accessRecovery,
  },
});
