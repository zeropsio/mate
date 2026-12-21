import { MATE_SHAPE_IDS, MATE_TINT_IDS, type MateMarkState } from "@t3tools/shared/brand";

import { MateFace, type MateFaceSize } from "~/components/zerops/primitives";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, SpecimenMatrix, Specimens } from "../Specimen";
import { specimenLabel, variantsOf } from "../specimenLabel";

const STATES = variantsOf<MateMarkState>({
  idle: true,
  working: true,
  needs: true,
  surprise: true,
  done: true,
  blink: true,
  sleep: true,
  waking: true,
  closed: true,
});
const SIZES: ReadonlyArray<MateFaceSize> = [16, 20, 24, 32, 36, 40, 44, 56, 64];

function MateFaceSpecimens() {
  return (
    <Specimens>
      <SpecimenBlock note="Its tint names it; its eyes carry its state." title="Tints and states">
        <SpecimenMatrix
          rowProp="tint"
          rows={MATE_TINT_IDS}
          columnProp="state"
          columns={STATES}
          render={(tint, state) => <MateFace size={32} state={state} tint={tint} />}
        />
      </SpecimenBlock>
      <SpecimenBlock title="Sizes">
        <SpecimenGrid>
          {SIZES.map((size) => (
            <Specimen key={size} label={specimenLabel({ size, tint: "coral" })}>
              <MateFace size={size} state="idle" tint="coral" />
            </Specimen>
          ))}
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock note="A shape a person picks, or the Mate mark itself." title="Shapes">
        <SpecimenGrid>
          {MATE_SHAPE_IDS.map((shape) => (
            <Specimen key={shape} label={specimenLabel({ shape, size: 32 })}>
              <MateFace shape={shape} size={32} state="idle" tint="violet" />
            </Specimen>
          ))}
          <Specimen label={specimenLabel({ mark: true, size: 32 })}>
            <MateFace mark size={32} state="idle" tint="amber" />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock note="Brief moments a face plays, not states it rests in." title="Moments">
        <SpecimenGrid>
          <Specimen
            label={specimenLabel({ gaze: "up", state: "working", size: 64 })}
            note="Looking up at its work"
          >
            <MateFace gaze="up" size={64} state="working" tint="olive" />
          </Specimen>
          <Specimen label={specimenLabel({ restarting: true, size: 64 })} note="Restarting">
            <MateFace restarting size={64} state="idle" tint="rose" />
          </Specimen>
          <Specimen label={specimenLabel({ paces: true, size: 32 })} note="Pacing while it works">
            <MateFace paces size={32} state="working" tint="sky" />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock
        note="On a voice call, the face is the press: it leans in to listen, looks up while it works, and its mouth opens with its voice."
        title="On a voice call"
      >
        <SpecimenGrid>
          <Specimen label={specimenLabel({ voice: "listening", size: 64 })} note="Listening">
            <MateFace size={64} state="idle" tint="sky" voice="listening" />
          </Specimen>
          <Specimen
            label={specimenLabel({ gaze: "up", state: "working", size: 64 })}
            note="Working on what it heard"
          >
            <MateFace gaze="up" size={64} state="working" tint="sky" />
          </Specimen>
          <Specimen
            label={specimenLabel({ voice: "speaking", size: 64 })}
            note="Speaking, its mouth at the voice's loudness"
          >
            <span style={{ "--mate-face-level": 0.7 } as React.CSSProperties}>
              <MateFace size={64} state="idle" tint="sky" voice="speaking" />
            </span>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  );
}

export default defineKitSection({
  id: "mate-face",
  title: "MateFace",
  purpose:
    "A Mate: its tint, its shape, and its eyes carrying its state, wherever a Mate is drawn.",
  group: "Chosen",
  kind: "Identity",
  source: "apps/web/src/components/zerops/primitives/MateFace.tsx",
  render: () => <MateFaceSpecimens />,
});
