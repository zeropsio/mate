import { Button, InlineButton } from "~/components/ui/button";
import { DoorButton, FoldButton, InlineDoor, InlineFold, NameDoor } from "~/components/ui/opens";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

export default defineKitSection({
  id: "opens",
  title: "Folds and doors",
  purpose:
    "Presses that say by a sign what they open: a fold turns its ⌄ over, a door ends in the arrow that says where it leads. Both have the edge every press has.",
  group: "Chosen",
  kind: "Actions",
  source: "apps/web/src/components/ui/opens.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock title="A press that acts, for comparison: the same edge, no sign">
        <SpecimenGrid size="lg">
          <Specimen label='<Button variant="ghost">' note="quieter than the main press">
            <Button size="sm" variant="ghost">
              Not now
            </Button>
          </Specimen>
          <Specimen label='<InlineButton tone="act">' note="in a line of text">
            <p className="text-body">
              Mate can't read it now. <InlineButton tone="act">Try again</InlineButton>
            </p>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock title="A fold">
        <SpecimenGrid size="lg">
          <Specimen label="<FoldButton>">
            <FoldButton open={false}>More settings</FoldButton>
          </Specimen>
          <Specimen label="<FoldButton open>">
            <FoldButton open>Hide settings</FoldButton>
          </Specimen>
          <Specimen label="<InlineFold>" note="in a line of text">
            <InlineFold open={false}>Details</InlineFold>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock title="A door">
        <SpecimenGrid size="lg">
          <Specimen label="<DoorButton>" note="a page or a panel of Mate">
            <DoorButton>Open repository</DoorButton>
          </Specimen>
          <Specimen label='to="away"' note="leaves Mate">
            <DoorButton to="away">Open in Platform</DoorButton>
          </Specimen>
          <Specimen label='to="pop"' note="a pop or a drawer over this page">
            <DoorButton to="pop">Vault</DoorButton>
          </Specimen>
          <Specimen label='to="back"'>
            <DoorButton to="back">Personas</DoorButton>
          </Specimen>
          <Specimen label="<InlineDoor>" note="in a line of text">
            <InlineDoor>Automation settings</InlineDoor>
          </Specimen>
          <Specimen label="<NameDoor>" note="a name or a title that opens what it names">
            <NameDoor>Simple weather dashboard</NameDoor>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
