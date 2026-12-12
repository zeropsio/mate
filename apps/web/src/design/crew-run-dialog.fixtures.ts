/**
 * The crew's run dialog as Start opens it the first time; from a crew-run card that chose its
 * conversation's own Draft, which offers main instead; and Start held by a crewmate whose plan is
 * used up. Literal inputs of `CrewRunDialogView`.
 */
import type { ComponentProps } from "react";

import type { CrewRunDialogView } from "~/components/zerops/crew/CrewRunDialog";

const noop = () => {};

const start = (
  orMain: string | null = null,
  planUsedUp: string | null = null,
): ComponentProps<typeof CrewRunDialogView> => ({
  body: {
    canAct: true,
    current: true,
    error: null,
    hasLead: true,
    initial: { landing: "person", devGrant: false },
    mateName: "Fen",
    orMain,
    meter: "plan",
    planUsedUp,
    onCancel: noop,
    onStart: noop,
  },
  onClose: noop,
});

export const crewRunDialogFixtures = {
  start: start(),
  "own-draft": start("Builds in Draft · First page"),
  "plan-used-up": start(
    null,
    "Lead can't start: Claude Code's plan is used up until Dec 16, 3:00 AM.",
  ),
};
