import { Button } from "~/components/ui/button";
import { PlaceSwitch, PlaceSwitchItem } from "~/components/ui/place-switch";

import { definePlayground } from "../kitPlayground";

const PLACES = ["Plant shop", "Lark"] as const;

export default definePlayground({
  section: "place-switch",
  name: "PlaceSwitch",
  imports: 'import { PlaceSwitch, PlaceSwitchItem } from "~/components/ui/place-switch";',
  controls: { on: { kind: "enum", options: PLACES, note: "where the person stands" } },
  initial: { on: "Lark" },
  render: ({ on }) => (
    <PlaceSwitch label="Project and Mate" name="kit">
      {PLACES.map((place) => (
        <Button className="group/place flex min-w-0" key={place} variant="bare">
          <PlaceSwitchItem place={place} raised={place === on}>
            {place}
          </PlaceSwitchItem>
        </Button>
      ))}
    </PlaceSwitch>
  ),
  jsx: ({ on }) =>
    `<PlaceSwitch label="Project and Mate" name="kit">\n  <Button className="group/place" variant="bare"><PlaceSwitchItem raised>${on}</PlaceSwitchItem></Button>\n</PlaceSwitch>`,
  usage: {
    do: ["Use it in a header, between the places the page belongs to."],
    dont: ["Use it to choose a value: that is a segmented ToggleGroup."],
  },
});
