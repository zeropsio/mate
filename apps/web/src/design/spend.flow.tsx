import { PAGE_BARS, SpendBars } from "~/components/zerops/projects/ProjectSpend";

import { defineFlow } from "./mount";
import { spendFixtures, type SpendProps } from "./spend.fixtures";
import states from "./spend.states";

export default defineFlow(states, {
  view: ({ series }: SpendProps) => <SpendBars geometry={PAGE_BARS} series={series} />,
  frame: "popover",
  states: spendFixtures,
});
