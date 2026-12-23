import { Text } from "~/components/ui/text";
import { ChangeSiteTiles, StartTileView } from "~/components/zerops/addresses/ChangeSiteTiles";

import { defineFlow } from "./mount";
import { TILES_ROWS, type TilesRow } from "./tiles.fixtures";
import states from "./tiles.states";

/**
 * One row of tiles, the one look every surface draws a running copy's parts with: at a phone's
 * width it keeps two before its +N. The pop a state is about stands open.
 */
function Tiles({ place, parts, open, start }: TilesRow) {
  return (
    <div className="grid max-w-3xl content-start gap-3 p-8">
      <Text render={<h3 />} variant="meta">
        {place}
      </Text>
      {start === undefined ? (
        <ChangeSiteTiles open={open} parts={parts} place={place} />
      ) : (
        parts.map((part) => (
          <StartTileView key={part.key} part={part} press={() => {}} view={start} />
        ))
      )}
    </div>
  );
}

export default defineFlow(states, { view: Tiles, frame: "page", states: TILES_ROWS });
