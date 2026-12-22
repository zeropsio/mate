import type { FaceClusterSize } from "~/components/zerops/primitives";

import { CrewmatesMark } from "../CrewmatesMark";
import { definePlayground, jsxCode, jsxElement } from "../kitPlayground";
import type { KitCrewmate } from "./crewmates";

const WHO: ReadonlyArray<KitCrewmate> = ["ines", "theo", "mira", "pax", "nell", "rui"];

export default definePlayground({
  section: "face-cluster",
  name: "FaceCluster",
  imports: `import { FaceCluster } from "~/components/zerops/primitives";`,
  controls: {
    crewmates: {
      kind: "enum",
      options: ["1", "2", "3", "4", "5", "6"],
      note: "past three, the count stands beside it",
    },
    works: { kind: "boolean", note: "someone it stands for works: the turning ring" },
    asks: { kind: "boolean", note: "someone it stands for asks you: the dot in its corner" },
    size: { kind: "enum", options: ["36", "32", "20", "16"], note: "36 the menu, 20 a row" },
    ground: { kind: "enum", options: ["card", "popover", "toolbar"], note: "rings and cuts it" },
  },
  initial: { crewmates: "3", works: true, asks: false, size: "32", ground: "card" },
  render: ({ crewmates, works, asks, size, ground }) => (
    <CrewmatesMark
      asks={asks}
      ground={ground}
      size={Number(size) as FaceClusterSize}
      who={WHO.slice(0, Number(crewmates))}
      works={works}
    />
  ),
  jsx: ({ works, asks, size, ground }) =>
    jsxElement(
      "FaceCluster",
      {
        faces: jsxCode("faces"),
        works,
        asks,
        size: Number(size),
        ground,
      },
      undefined,
      { size: 36, ground: "menu", works: false, asks: false },
    ),
  usage: {
    do: [
      "Stand it for a project's Mates in the menu, and for one of a Mate's crews in a compact place: the top bar, the crews card.",
      "Turn its ring (works) while anyone it stands for works, and set its dot (asks) while anyone asks you.",
      "Draw the count of the rest beside it, as a quiet +N.",
      "Name its ground where it is not the menu's, so its faces' rings and its corner cut cleanly.",
    ],
    dont: [
      "Stand it for the crew at work where its lights have room: each crewmate shows there.",
      "Draw the count over a face, or a mark of what a crewmate runs on.",
      "Re-sort a crew's faces when one starts to work or ask: its ring and its dot say that.",
    ],
  },
});
