import { StateWord } from "~/components/ui/state-word";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

function StateWordSpecimens() {
  return (
    <Specimens>
      <SpecimenBlock note="A row's named state, as every surface draws it." title="Tones">
        <SpecimenGrid size="md">
          <Specimen label='tone="neutral"' note="Waits on someone else">
            <StateWord tone="neutral">Waits on Ana</StateWord>
          </Specimen>
          <Specimen label='tone="warning"' note="Waits on the reader: their press">
            <StateWord tone="warning">Waits on you</StateWord>
          </Specimen>
          <Specimen label='tone="info" pulse' note="Something runs now">
            <StateWord pulse tone="info">
              Merging after its check
            </StateWord>
          </Specimen>
          <Specimen label='tone="danger"' note="A failure: its word and a dot">
            <StateWord tone="danger">Check didn't pass</StateWord>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  );
}

export default defineKitSection({
  id: "state-word",
  title: "State word",
  purpose:
    "A named state's words in its ink: amber only when it waits on the reader, a breathing dot while something runs, a dot for a failure. The same on a row, a card and the phone.",
  group: "Chosen",
  kind: "Labels",
  source: "apps/web/src/components/ui/state-word.tsx",
  render: () => <StateWordSpecimens />,
});
