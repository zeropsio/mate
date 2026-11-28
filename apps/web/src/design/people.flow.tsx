import { ProjectAccessTable } from "~/components/zerops/projects/ProjectAccessTable";

import { defineFlow } from "./mount";
import { peopleFixtures } from "./people.fixtures";
import states from "./people.states";

type TableProps = Parameters<typeof ProjectAccessTable>[0];

export default defineFlow<(typeof states.states)[number], TableProps, TableProps["view"]["kind"]>(
  states,
  {
    view: ProjectAccessTable,
    frame: "page",
    states: peopleFixtures,
  },
);
