import { ProjectSpendRowView } from "~/components/zerops/projects/ProjectSpend";

import { defineFlow } from "./mount";
import { spendFixtures } from "./spend.fixtures";
import states from "./spend.states";

type SpendProps = Parameters<typeof ProjectSpendRowView>[0];

export default defineFlow<(typeof states.states)[number], SpendProps, SpendProps["state"]["kind"]>(
  states,
  {
    view: ProjectSpendRowView,
    frame: "popover",
    states: spendFixtures,
  },
);
