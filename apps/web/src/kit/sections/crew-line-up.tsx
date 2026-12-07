import { crewLineUp, type CrewLineUpInput } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { CREW_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";

import { Card } from "~/components/ui/card";
import { MenuItem, MenuPopup } from "~/components/ui/menu";
import { CrewLineUp } from "~/components/zerops/primitives";

import { defineKitSection } from "../kitSection";
import { KIT_CREWS, KIT_READER, type KitCrew } from "../playground/crewmates";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";
import { specimenLabel } from "../specimenLabel";

const ignore = () => undefined;

/** A crew's line-up as a card holds it, pressable as the Crew tab's is. */
function LineUp({
  crew,
  size = 44,
  editing = false,
  you = true,
  width = "card",
  marked,
  open,
}: {
  readonly crew: KitCrew;
  readonly size?: CrewLineUpInput["size"];
  readonly editing?: boolean;
  readonly you?: boolean;
  /** `card` the Crew tab's card; `narrow` a card too narrow for its line. */
  readonly width?: "card" | "narrow";
  readonly marked?: string;
  readonly open?: string;
}) {
  return (
    <Card className={width === "narrow" ? "w-72" : "w-full"} size="md" variant="flat">
      <CrewLineUp
        ghostMenu={() => (
          <MenuPopup align="start" width="sm">
            <MenuItem onClick={ignore}>{CREW_WORDS.newCrewmate}</MenuItem>
          </MenuPopup>
        )}
        lineUp={crewLineUp({
          seats: KIT_CREWS[crew],
          you: you ? KIT_READER : null,
          editing,
          size,
          marked,
          open,
        })}
        onFace={ignore}
        onRemove={ignore}
      />
    </Card>
  );
}

function CrewLineUpSpecimens() {
  return (
    <Specimens>
      <SpecimenBlock
        note="Its seats in the order the work flows, a caption over each group, names under the faces."
        title="Crews"
      >
        <SpecimenGrid size="lg">
          <Specimen label={specimenLabel({ size: 44 })} note="Three crewmates">
            <LineUp crew="three" />
          </Specimen>
          <Specimen label={specimenLabel({ size: 44, you: true })} note="You in Reviews">
            <LineUp crew="you" />
          </Specimen>
          <Specimen label={specimenLabel({ size: 44 })} note="Six">
            <LineUp crew="six" />
          </Specimen>
          <Specimen label={specimenLabel({ size: 36 })} note="Nine, at 36">
            <LineUp crew="nine" />
          </Specimen>
          <Specimen
            label={specimenLabel({ size: 36 })}
            note="Too wide for its card: Builds wraps under its caption"
          >
            <LineUp crew="nine" width="narrow" />
          </Specimen>
          <Specimen label={specimenLabel({ size: 44 })} note="A name of 14 characters">
            <LineUp crew="long" />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock note="A face's corner says its state, and only that." title="States">
        <SpecimenGrid size="lg">
          <Specimen note="Two at work, one asking">
            <LineUp crew="states" />
          </Specimen>
          <Specimen note="A set-up that failed">
            <LineUp crew="failed" />
          </Specimen>
          <Specimen note="Leaving with the crew Remove crew asks about">
            <LineUp crew="leaving" />
          </Specimen>
          <Specimen note="Marked: the crewmate whose conversation is open">
            <LineUp crew="three" marked="theo" />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock note="A missing seat is a ghost seat under its caption." title="Ghost seats">
        <SpecimenGrid size="lg">
          <Specimen note="No lead yet">
            <LineUp crew="noLead" you={false} />
          </Specimen>
          <Specimen note="No crew yet">
            <LineUp crew="empty" you={false} />
          </Specimen>
          <Specimen label={specimenLabel({ editing: true })} note="Being edited">
            <LineUp crew="you" editing />
          </Specimen>
          <Specimen label={specimenLabel({ editing: true })} note="A new crew">
            <LineUp crew="empty" editing />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock note="The crews' popover." title="At 32">
        <SpecimenGrid size="md">
          <Specimen label={specimenLabel({ size: 32 })}>
            <LineUp crew="three" size={32} />
          </Specimen>
          <Specimen label={specimenLabel({ size: 32 })} note="Theo's conversation is open">
            <LineUp crew="states" marked="theo" size={32} />
          </Specimen>
          <Specimen label={specimenLabel({ size: 32 })} note="Six">
            <LineUp crew="six" size={32} />
          </Specimen>
          <Specimen label={specimenLabel({ size: 32 })} note="A name of 14 characters">
            <LineUp crew="long" size={32} />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  );
}

export default defineKitSection({
  id: "crew-line-up",
  title: "CrewLineUp",
  purpose:
    "A crew's people on one line, grouped by seat: the one drawing of a crew wherever its people are shown.",
  group: "Chosen",
  kind: "Identity",
  source: "apps/web/src/components/zerops/primitives/CrewLineUp.tsx",
  render: () => <CrewLineUpSpecimens />,
});
