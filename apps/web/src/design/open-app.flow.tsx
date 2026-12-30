import { Text } from "~/components/ui/text";
import { OpenApp, OpenAppView } from "~/components/zerops/addresses/OpenApp";

import { defineFlow } from "./mount";
import { OPEN_APP_ROWS, type OpenAppRow } from "./open-app.fixtures";
import states from "./open-app.states";

/** The one button that opens an app, as a row and as a card draw it; its list open where the state is about it. */
function OpenAppFlow({ place, parts, open = false, start }: OpenAppRow) {
  const [front] = parts;
  return (
    <div className="grid min-h-120 max-w-3xl content-start gap-6 p-8">
      {(["card", "row"] as const).map((size) => (
        <div className="flex items-center justify-between gap-3" key={size}>
          <Text render={<h3 />} variant="meta">
            {`${place}, ${size === "row" ? "in a row" : "on a card"}`}
          </Text>
          {start === undefined || front === undefined ? (
            <OpenApp open={open && size === "row"} parts={parts} place={place} size={size} />
          ) : (
            <OpenAppView
              front={front}
              open={open && size === "row"}
              parts={parts}
              place={place}
              size={size}
              start={{ view: start, press: () => {} }}
            />
          )}
        </div>
      ))}
    </div>
  );
}

export default defineFlow(states, { view: OpenAppFlow, frame: "page", states: OPEN_APP_ROWS });
