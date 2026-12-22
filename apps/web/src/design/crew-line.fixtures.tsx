import type { CrewPulseLine } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import type { MateMarkState, MateTintId } from "@t3tools/shared/brand";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { CrewPulseRow } from "~/components/zerops/crew/CrewPulseRow";

import { minutesAgo } from "./time.fixtures";

/** A face on a crew's line. */
export const face = (key: string, tint: MateTintId, state: MateMarkState) => ({
  key,
  tint,
  shape: undefined,
  state,
});

const LEAD = face("ines", "violet", "idle");
const THEO = face("theo", "sky", "working");
const JUNO = face("juno", "coral", "working");

/** A crew's line that has stood so for `minutes`. */
export const line = (minutes: number, fields: Partial<CrewPulseLine>): CrewPulseLine => ({
  crewId: "main",
  name: "Harvest crew",
  state: "works",
  upNext: false,
  faces: [LEAD],
  more: 0,
  words: "",
  since: minutesAgo(minutes),
  progress: { done: 11, total: 20 },
  ...fields,
});

interface Scene {
  readonly line: CrewPulseLine;
  readonly press?: string;
}

/** A crew's line at the widths it stands at: the composer's, the same with its crew named, a card's. */
export function CrewLineScene({ line: drawn, press }: Scene) {
  const end = press === undefined ? undefined : <Button size="sm">{press}</Button>;
  return (
    <div className="grid w-full max-w-3xl gap-4">
      <Card size="sm">
        <CrewPulseRow end={end} line={drawn} />
      </Card>
      <Card size="sm">
        <CrewPulseRow end={end} line={drawn} named />
      </Card>
      <Card className="w-80" size="sm">
        <CrewPulseRow end={end} line={drawn} />
      </Card>
    </div>
  );
}

export const crewLineScenes = {
  one: { line: line(4, { faces: [THEO], words: "Theo is working" }) },
  several: { line: line(42, { faces: [THEO, JUNO, LEAD], more: 1, words: "4 working" }) },
  checking: { line: line(2, { words: "Checking the finished work" }) },
  update: { line: line(17, { state: "waits", words: "Waits for Lark's update" }) },
  still: { line: line(3, { state: "still", words: "Nobody is working" }) },
  asks: {
    line: line(4, {
      state: "asks",
      faces: [face("pax", "olive", "needs")],
      words: "Pax asks you something",
    }),
    press: "Answer",
  },
  paused: { line: line(95, { state: "waits", words: "The crew is paused" }) },
  "up-next": {
    line: line(60, { state: "waits", upNext: true, words: "Up next, after Guestbook crew" }),
  },
  long: {
    line: line(60, {
      name: "Checkout, payments and invoicing crew",
      state: "waits",
      upNext: true,
      words: "Up next, after Warehouse and delivery planning crew",
    }),
  },
} satisfies Record<string, Scene>;
