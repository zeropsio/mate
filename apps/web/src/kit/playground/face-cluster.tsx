import { crewCluster } from "@t3tools/client-runtime/zerops/crew/crewLineUp";

import { FaceCluster, type FaceClusterSize } from "~/components/zerops/primitives";

import { definePlayground, jsxCode, jsxElement } from "../kitPlayground";
import { KIT_CREWMATES, type KitCrewmate } from "./crewmates";

const WHO: ReadonlyArray<KitCrewmate> = ["ines", "theo", "mira", "pax", "nell", "rui"];
const STATES = ["idle", "working", "asks"] as const;

export default definePlayground({
  section: "face-cluster",
  name: "FaceCluster",
  imports: `import { crewCluster } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { FaceCluster } from "~/components/zerops/primitives";`,
  controls: {
    crewmates: {
      kind: "enum",
      options: ["1", "2", "3", "4", "5", "6"],
      note: "past three, the count stands beside it",
    },
    first: { kind: "enum", options: STATES, note: "the first crewmate's state: the corner" },
    third: { kind: "enum", options: STATES, note: "the third's: the dot wins over the spinner" },
    size: { kind: "enum", options: ["36", "32", "20", "16"], note: "32 the pill, 20 a row" },
    ground: { kind: "enum", options: ["card", "popover", "toolbar"], note: "rings and cuts it" },
  },
  initial: { crewmates: "3", first: "idle", third: "idle", size: "32", ground: "card" },
  render: ({ crewmates, first, third, size, ground }) => {
    const cluster = crewCluster(
      WHO.slice(0, Number(crewmates)).map((who, index) => ({
        ...KIT_CREWMATES[who],
        state: index === 0 ? first : index === 2 ? third : "idle",
      })),
    );
    return (
      <span className="flex items-center gap-1">
        <FaceCluster
          corner={cluster.corner}
          emptySeat={cluster.emptySeat}
          faces={cluster.faces}
          ground={ground}
          size={Number(size) as FaceClusterSize}
        />
        {cluster.more === 0 ? null : (
          <span className="text-caption font-medium text-muted-foreground tabular-nums">{`+${String(cluster.more)}`}</span>
        )}
      </span>
    );
  },
  jsx: ({ size, ground }) =>
    jsxElement(
      "FaceCluster",
      {
        faces: jsxCode("cluster.faces"),
        corner: jsxCode("cluster.corner"),
        emptySeat: jsxCode("cluster.emptySeat"),
        size: Number(size),
        ground,
      },
      undefined,
      { size: 36, ground: "menu" },
    ),
  usage: {
    do: [
      "Stand it for all of a Mate's crewmates, each once, in compact places: the pill, the menu's Mate row, the record row.",
      "Build its faces, count and corner with crewCluster: the order given never re-sorts with state.",
      "Draw the count of the rest beside it, as a quiet +N.",
      "Name its ground where it is not the menu's, so its faces' rings and its corner cut cleanly.",
    ],
    dont: [
      "Stand it for one crew among several: two crews sharing crewmates would look the same.",
      "Draw the count over a face, or a mark of what a crewmate runs on.",
      "Re-sort its faces when one starts to work or ask: its corner says that.",
    ],
  },
});
