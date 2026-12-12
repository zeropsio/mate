/**
 * The crew's run dialog as Start opens it the first time, for a crew whose logins are all on a
 * Claude plan (no money row: the plan's stop and the hours are its limits), all on an API key
 * (money and hours), and one on each (both); as Keep going opens it on a run its time limit
 * paused; and from a crew-run card that chose its conversation's own Draft, which offers main
 * instead; and Start held by a crewmate whose plan is used up. Literal inputs of `CrewRunDialogView`.
 */
import type { CrewMeter } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import type { ComponentProps } from "react";

import type { CrewRunDialogView } from "~/components/zerops/crew/CrewRunDialog";

const noop = () => {};

const start = (
  meter: CrewMeter,
  orMain: string | null = null,
  planUsedUp: string | null = null,
): ComponentProps<typeof CrewRunDialogView> => ({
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
      orMain,
      meter,
      plan: "your Claude plan",
      planUsedUp,
      spendBlocker: null,
      onCancel: noop,
      onStart: noop,
    },
  },
  onClose: noop,
});

const resume: ComponentProps<typeof CrewRunDialogView> = {
  body: {
    kind: "resume",
    props: {
      canAct: true,
      error: null,
      hasLead: true,
      mateName: "Fen",
      meter: "plan",
      plan: "your Claude plan",
      spendBlocker: null,
      onCancel: noop,
      onResume: noop,
      run: {
        id: "run-1",
        state: "paused",
        reason: "time",
        reasonDetail: null,
        startedBy: "user-1",
        startedAt: "2026-12-03T08:00:00.000Z",
        elapsedMs: 8 * 3_600_000,
        spentUsd: 0,
        usagePercent: 42,
        options: {
          budgetUsd: "unlimited",
          timeLimitHours: 8,
          stopAtUsagePercent: 80,
          landing: "person",
          devGrant: false,
          leadMayStart: false,
        },
      },
    },
  },
  onClose: noop,
};

export const crewRunDialogFixtures = {
  plan: start("plan"),
  metered: start("metered"),
  mixed: start("mixed"),
  resume,
  "own-draft": start("plan", "Builds in Draft · First page"),
  "plan-used-up": start(
    "plan",
    null,
    "Lead can't start: Claude Code's plan is used up until Dec 16, 3:00 AM.",
  ),
};
