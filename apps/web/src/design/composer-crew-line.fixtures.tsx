import type { CrewPulseLine } from "@t3tools/client-runtime/zerops/crew/crewPulse";

import { ComposerRoomHeld } from "~/components/chat/ComposerStandIn";
import type { CrewsCardFrom } from "~/components/chat/appBar/crewsCard";
import { Button } from "~/components/ui/button";
import { PopoverCreateHandle } from "~/components/ui/popover";
import { CrewLineDrawer } from "~/components/zerops/crew/ConversationCrewLine";

import { face, line as harvestLine } from "./crew-line.fixtures";

const THEO = face("theo", "sky", "working");
const MIRA = face("mira", "olive", "working");
const LEAD = face("ines", "violet", "idle");

/** Guestbook crew's line, three of its seven pieces in. */
const line = (minutes: number, fields: Partial<CrewPulseLine>): CrewPulseLine =>
  harvestLine(minutes, {
    crewId: "guestbook",
    name: "Guestbook crew",
    progress: { done: 3, total: 7 },
    ...fields,
  });

/** The card the line opens stands in the top bar, which this page does not draw. */
const HANDLE = PopoverCreateHandle<CrewsCardFrom>();

interface Scene {
  readonly line: CrewPulseLine | null;
  readonly named?: boolean;
  /** The press of what waits on the reader, by its label. */
  readonly press?: string;
  /** The conversation column's width, as the window leaves it. */
  readonly width?: number;
}

/** The composer at a conversation's foot, the Mate's crew line on its top edge. */
export function ComposerCrewLineScene({ line: drawn, named = false, press, width = 760 }: Scene) {
  return (
    <div className="flex h-72 w-full flex-col justify-end" style={{ maxWidth: width }}>
      <CrewLineDrawer
        end={press === undefined ? null : <Button size="sm">{press}</Button>}
        handle={HANDLE}
        line={drawn}
        named={named}
      />
      <div
        className="chat-composer-glass-shell relative mx-auto w-full max-w-3xl"
        data-slot="composer-shell"
      >
        <div className="chat-composer-glass-host relative z-10 w-full">
          <ComposerRoomHeld />
        </div>
      </div>
    </div>
  );
}

const AT_WORK = line(4, { faces: [THEO, MIRA], words: "Theo and Mira are working" });

export const composerCrewLineScenes = {
  "one-crew": { line: AT_WORK },
  "two-crews": { line: AT_WORK, named: true },
  asks: {
    line: line(4, { state: "asks", faces: [face("pax", "coral", "needs")], words: "Pax asks" }),
    press: "Answer",
  },
  review: {
    line: line(9, { state: "asks", faces: [THEO], words: "1 to review" }),
    press: "Review",
  },
  update: { line: line(17, { state: "waits", words: "Waits for Lark's update" }) },
  colleague: { line: line(6, { faces: [THEO, MIRA], words: "Theo and Mira are working" }) },
  narrow: {
    line: line(12, {
      name: "Checkout, payments and invoicing crew",
      faces: [THEO, MIRA, LEAD],
      more: 2,
      words: "5 working",
    }),
    named: true,
    width: 340,
  },
  none: { line: null },
} satisfies Record<string, Scene>;
