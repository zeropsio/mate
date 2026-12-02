/**
 * The crew's run dialog as Start opens it the first time, for a crew whose logins are all on a
 * Claude plan (no money row: the plan's stop and the hours are its limits), all on an API key
 * (money and hours), and one on each (both). Literal inputs of `CrewRunDialogView`.
 */
import type { CrewMeter } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import type { ComponentProps } from "react";

import type { CrewRunDialogView } from "~/components/zerops/crew/CrewRunDialog";

const noop = () => {};

const start = (meter: CrewMeter): ComponentProps<typeof CrewRunDialogView> => ({
  body: {
    kind: "start",
    props: {
      canAct: true,
      current: true,
      error: null,
      hasLead: true,
      initial: {
        budget: null,
        budgetText: "",
        time: "amount",
        timeText: "8",
        usageStop: true,
        usagePercent: 80,
        landing: "person",
        devGrant: false,
        leadMayStart: false,
      },
      mateName: "Fen",
      meter,
      plan: "your Claude plan",
      spendBlocker: null,
      onCancel: noop,
      onStart: noop,
    },
  },
  onClose: noop,
});

export const crewRunDialogFixtures = {
  plan: start("plan"),
  metered: start("metered"),
  mixed: start("mixed"),
};
