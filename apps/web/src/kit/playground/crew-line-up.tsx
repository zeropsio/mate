import { crewLineUp, type CrewLineUpSeat } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { CREW_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";

import { Card } from "~/components/ui/card";
import { MenuItem, MenuPopup } from "~/components/ui/menu";
import { CrewLineUp } from "~/components/zerops/primitives";

import { definePlayground, jsxCode, jsxElement } from "../kitPlayground";
import { KIT_CREWS, KIT_READER, kitSeat, type KitCrewmate } from "./crewmates";

const CREWS = [
  "three",
  "six",
  "nine",
  "states",
  "failed",
  "noLead",
  "leaving",
  "long",
  "empty",
] as const;
const BUILDERS: ReadonlyArray<KitCrewmate> = ["theo", "pax", "rui", "kit", "edda", "moss", "lark"];
const FACE_STATES = ["as is", "idle", "working", "asks", "failed", "leaving"] as const;
const ignore = () => undefined;

/**
 * The crew picked, with the count of builders asked (each one's coming or going glides) and its
 * first crewmate in the state asked.
 */
function seatsOf(
  crew: (typeof CREWS)[number],
  builders: string,
  first: (typeof FACE_STATES)[number],
): ReadonlyArray<CrewLineUpSeat> {
  const picked = KIT_CREWS[crew];
  const seats =
    builders === "as is"
      ? picked
      : [
          ...picked.filter((seat) => seat.kind !== "writer"),
          ...BUILDERS.slice(0, Number(builders)).map((who) => kitSeat(who, "writer")),
        ];
  return first === "as is"
    ? seats
    : seats.map((seat, index) => (index === 0 ? { ...seat, state: first } : seat));
}

export default definePlayground({
  section: "crew-line-up",
  name: "CrewLineUp",
  imports: `import { crewLineUp } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { CrewLineUp } from "~/components/zerops/primitives";`,
  controls: {
    crew: { kind: "enum", options: CREWS, note: "who sits where, from the crew's snapshot" },
    builders: {
      kind: "enum",
      options: ["as is", "0", "1", "2", "3", "4", "5", "6", "7"],
      note: "change it: a face coming or going glides",
    },
    first: { kind: "enum", options: FACE_STATES, note: "its first crewmate's state" },
    size: { kind: "enum", options: ["44", "32"], note: "44 a card's body, 32 a popover's" },
    editing: { kind: "boolean", note: "ghost seats end Builds and Reviews; faces can be removed" },
    you: { kind: "boolean", note: "the reader stands in Reviews while nobody sits there" },
    narrow: { kind: "boolean", note: "a card too narrow for its line: Builds wraps" },
    presses: { kind: "boolean", note: "faces open their crewmate; without, they only show" },
  },
  initial: {
    crew: "three",
    builders: "as is",
    first: "as is",
    size: "44",
    editing: false,
    you: true,
    narrow: false,
    presses: true,
  },
  render: ({ crew, builders, first, size, editing, you, narrow, presses }) => (
    <Card className={narrow ? "w-72" : "w-124.5 max-w-full"} size="md" variant="flat">
      <CrewLineUp
        ghostMenu={
          presses
            ? () => (
                <MenuPopup align="start" width="sm">
                  <MenuItem onClick={ignore}>{CREW_WORDS.newCrewmate}</MenuItem>
                </MenuPopup>
              )
            : undefined
        }
        lineUp={crewLineUp({
          seats: seatsOf(crew, builders, first),
          you: you ? KIT_READER : null,
          editing,
          size: size === "32" ? 32 : 44,
        })}
        onFace={presses ? ignore : undefined}
        onRemove={presses ? ignore : undefined}
      />
    </Card>
  ),
  jsx: ({ size, editing, you, presses }) =>
    jsxElement(
      "CrewLineUp",
      {
        lineUp: jsxCode(
          `crewLineUp({ seats, you: ${you ? "reader" : "null"}, editing: ${String(editing)}, size: ${size} })`,
        ),
        onFace: presses ? jsxCode("openCrewmate") : undefined,
        onRemove: presses && editing ? jsxCode("removeFromCrew") : undefined,
        ghostMenu: presses && editing ? jsxCode("(kind) => <MenuPopup>…</MenuPopup>") : undefined,
      },
      undefined,
      {},
    ),
  usage: {
    do: [
      "Draw a crew's people with it wherever they are shown: the Crew tab's card, the crews' popover, the Mate's proposal, a standing crew offered.",
      "Build its view model with crewLineUp from the crew's seats and the reader; it decides the ghost seats and the size.",
      "Give a face a press where it opens something: a crewmate's page, its conversation, its job.",
      "Hand the ghost seats a menu while the crew is edited: the Mate's other crewmates, then New crewmate.",
    ],
    dont: [
      "List a crew as rows or a table of labels: its people are faces on one line.",
      "Put what a crewmate runs on on its corner: the corner says its state only.",
      "Scale it down or clip it to fit: past six faces it draws at 36, and Builds wraps under its caption.",
      "Make the reader a press: You stands in Reviews and opens nothing.",
    ],
  },
});
