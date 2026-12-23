import { Button } from "~/components/ui/button";
import { PlaceSwitch, PlaceSwitchItem } from "~/components/ui/place-switch";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

const PLACES = ["Plant shop", "Lark"] as const;

export default defineKitSection({
  id: "place-switch",
  title: "Place switch",
  purpose: "The places a page belongs to, side by side, the one the person stands on raised.",
  group: "Kit",
  kind: "Navigation",
  source: "apps/web/src/components/ui/place-switch.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock title="Where the person stands">
        <SpecimenGrid size="md">
          {PLACES.map((on) => (
            <Specimen key={on} label={`on ${on}`}>
              <PlaceSwitch label="Project and Mate" name="kit">
                {PLACES.map((place) => (
                  <Button className="group/place flex min-w-0" key={place} variant="bare">
                    <PlaceSwitchItem place={place} raised={place === on}>
                      {place}
                    </PlaceSwitchItem>
                  </Button>
                ))}
              </PlaceSwitch>
            </Specimen>
          ))}
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
