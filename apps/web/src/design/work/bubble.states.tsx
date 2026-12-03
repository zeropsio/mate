import { MateFace } from "~/components/zerops/primitives/MateFace";
import { PanelBar } from "~/components/ui/panel-bar";
import { Text } from "~/components/ui/text";
import { WorkBubbleView } from "~/components/zerops/work/WorkBubble";

import type { WorkStates } from "../workHarness";

type Phases = Parameters<typeof WorkBubbleView>[0]["work"]["phases"];

function phase(
  count: number,
  waits = 0,
  activity: Pick<Phases["draft"], "runs" | "failed"> = {},
): Phases["draft"] {
  return { count, waits, items: { length: count }, ...activity };
}

const absent = phase(0);
const live = { ...absent, items: { length: 1 } };
const empty = { draft: absent, preview: absent, stage: absent, production: absent };
const several = { draft: phase(3, 1), preview: phase(2, 2), stage: phase(1), production: live };
const hundred = {
  draft: phase(100, 8),
  preview: phase(100, 26),
  stage: phase(100),
  production: live,
};

function bubble(phases: Phases, { mine = false, narrow = false } = {}) {
  return (
    <main className="mx-auto max-w-6xl px-6 py-8">
      <PanelBar className={narrow ? "max-w-96" : undefined}>
        <MateFace size={24} state="idle" tint="violet" />
        <Text className="shrink-0" variant="heading">
          Anya
        </Text>
        <WorkBubbleView app="Delete me" onOpen={() => {}} work={{ phases, mine }} />
      </PanelBar>
    </main>
  );
}

export default {
  "bubble-empty": bubble(empty),
  "bubble-one-making": bubble({ ...empty, draft: phase(1) }),
  "bubble-one-ready": bubble({ ...empty, draft: phase(1, 1) }),
  "bubble-several": bubble(several),
  "bubble-running": bubble({
    ...several,
    draft: phase(3, 0, { runs: "Checking" }),
  }),
  "bubble-failed": bubble({
    ...several,
    preview: phase(2, 0, { failed: "Did not pass" }),
  }),
  "bubble-building": bubble({
    draft: phase(1),
    preview: absent,
    stage: phase(2, 0, { runs: "Building" }),
    production: live,
  }),
  "bubble-weeks-merged": bubble({ ...empty, draft: phase(2), stage: phase(30) }),
  "bubble-going-live": bubble({
    ...empty,
    preview: phase(1),
    stage: phase(2),
    production: phase(0, 0, { runs: "Going live" }),
  }),
  "bubble-hundred": bubble(hundred),
  "bubble-mine": bubble(
    { draft: phase(21, 12), preview: phase(45, 26), stage: phase(9), production: live },
    { mine: true },
  ),
  "bubble-short": bubble(hundred, { narrow: true }),
} satisfies WorkStates;
