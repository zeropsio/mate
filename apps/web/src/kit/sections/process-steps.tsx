import { ProcessSteps } from "~/components/zerops/primitives";
import type { ProcessStep, ProcessSubRow } from "~/components/zerops/primitives";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

const STEPS: ReadonlyArray<ProcessStep> = [
  { id: "build", label: "Build", state: "done", stateLabel: "Done", durationMs: 42_000 },
  { id: "deploy", label: "Deploy", state: "running", stateLabel: "Running", durationMs: 12_000 },
  { id: "address", label: "Give it an address", state: "queued", stateLabel: "Waiting" },
];

const FAILED: ReadonlyArray<ProcessStep> = [
  { id: "build", label: "Build", state: "done", stateLabel: "Done", durationMs: 42_000 },
  {
    id: "deploy",
    label: "Deploy",
    state: "failed",
    stateLabel: "Failed",
    note: "exit 1",
    durationMs: 9_000,
  },
];

const SKIPPED: ReadonlyArray<ProcessStep> = [
  { id: "build", label: "Build", state: "done", stateLabel: "Done", durationMs: 42_000 },
  { id: "address", label: "Give it an address", state: "skipped", stateLabel: "Skipped" },
];

/** A sheet's Checks fold: the Draft's check, step by step. */
const CHECK_ROWS: ReadonlyArray<ProcessSubRow> = [
  { id: "build", glyph: "done", title: "Build", time: "1m 12s" },
  { id: "deploy", glyph: "running", title: "Deploy" },
  { id: "health", glyph: "waiting", title: "Health check" },
];

export default defineKitSection({
  id: "process-steps",
  title: "ProcessSteps",
  purpose:
    "A Zerops process's steps as Zerops runs them: each step's mark and words, its time at the end; a list of results on its own.",
  group: "Chosen",
  kind: "Feedback",
  source: "apps/web/src/components/zerops/primitives/ProcessSteps.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock note="Each step's mark and words, its time at the end." title="Steps">
        <SpecimenGrid size="lg">
          <Specimen label="steps" note="Steps under way">
            <div className="w-full max-w-[28rem]">
              <ProcessSteps steps={STEPS} />
            </div>
          </Specimen>
          <Specimen label="steps" note="A step with nothing to do">
            <div className="w-full max-w-[28rem]">
              <ProcessSteps steps={SKIPPED} />
            </div>
          </Specimen>
          <Specimen label="steps" note="A step that failed">
            <div className="w-full max-w-[28rem]">
              <ProcessSteps steps={FAILED} />
            </div>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock
        note="A list of results on its own, where it stands in a sheet's fold."
        title='density="rows"'
      >
        <SpecimenGrid size="lg">
          <Specimen label="rows" note="A Draft's check, step by step">
            <div className="w-full max-w-[36rem]">
              <ProcessSteps aria-label="Checks" density="rows" rows={CHECK_ROWS} />
            </div>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
