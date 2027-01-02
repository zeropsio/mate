import { Text } from "~/components/ui/text";
import { OpenApp } from "~/components/zerops/addresses/OpenApp";

import { defineFlow } from "./mount";
import { OPEN_APP_ROWS, type OpenAppRow } from "./open-app.fixtures";
import states from "./open-app.states";

/** The one button that opens an app, as a card and as a row draw it, the row's list open. */
function OpenAppFlow(list: OpenAppRow) {
  return (
    <div className="grid min-h-120 max-w-3xl content-start gap-6 p-8">
      {(["card", "row"] as const).map((size) => (
        <div className="flex items-center justify-between gap-3" key={size}>
          <Text render={<h3 />} variant="meta">
            {`${list.place}, ${size === "row" ? "in a row" : "on a card"}`}
          </Text>
          <OpenApp {...list} open={size === "row"} size={size} />
        </div>
      ))}
    </div>
  );
}

export default defineFlow(states, { view: OpenAppFlow, frame: "page", states: OPEN_APP_ROWS });
