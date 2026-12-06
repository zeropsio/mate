import { ChevronRightIcon, GlobeIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { MateFace, PersonAvatar, ProcessSteps } from "~/components/zerops/primitives";
import type { ProcessBlockItem, ProcessStep, ProcessSubRow } from "~/components/zerops/primitives";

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

const LARK = <MateFace size={16} state="idle" tint="violet" />;
const PAX = <MateFace size={16} state="needs" tint="coral" />;
const THEO = <MateFace size={16} state="working" tint="sky" />;
const YOU = <PersonAvatar name="Dana" size={24} />;

/** A Draft that waits on the person: Built, then their block with one filled press. */
export const PROCESS_BLOCK_DRAFT: ReadonlyArray<ProcessBlockItem> = [
  {
    kind: "step",
    id: "built",
    mark: "done",
    title: "Built",
    actor: { face: LARK, name: "Lark" },
    trailing: (
      <Button size="xs" variant="ghost-muted">
        What changed
        <ChevronRightIcon />
      </Button>
    ),
    time: "6m 20s",
  },
  {
    kind: "person",
    id: "you",
    title: "You",
    avatar: YOU,
    tone: "attention",
    presses: (
      <>
        <Button size="sm">Accept</Button>
        <Button size="sm" variant="secondary">
          <GlobeIcon />
          Open the Draft's site
        </Button>
      </>
    ),
    quiet: (
      <Button size="sm" variant="ghost">
        Ask Lark to change it
      </Button>
    ),
  },
];

/** A step whose rows wait on the person: the one that waits opens in place. */
export const PROCESS_BLOCK_ROWS: ReadonlyArray<ProcessBlockItem> = [
  {
    kind: "step",
    id: "build",
    mark: "yours",
    title: "Build",
    meter: { done: 0, total: 2 },
    rows: [
      { id: "wrap", glyph: "running", face: THEO, title: "Wrap option in the cart" },
      {
        id: "fee",
        glyph: "waits",
        face: PAX,
        title: "$4 fee in the order total",
        need: "Answer",
        time: "9m",
        open: true,
        body: {
          tone: "attention",
          items: [
            { kind: "said", key: "q", text: "Does the $4 fee apply per plant or per order?" },
            {
              kind: "presses",
              key: "p",
              presses: (
                <>
                  <Button size="sm" variant="secondary">
                    Per plant
                  </Button>
                  <Button size="sm" variant="secondary">
                    Per order
                  </Button>
                </>
              ),
            },
          ],
        },
      },
    ],
  },
  {
    kind: "step",
    id: "open",
    mark: "waiting",
    title: "Open a Draft",
    actor: { face: LARK, name: "Lark" },
  },
];

/** Merged work's last line: the release it goes out in, with that release's meter. */
export const PROCESS_BLOCK_AFTER: ReadonlyArray<ProcessBlockItem> = [
  { kind: "step", id: "stage", mark: "done", title: "Stage build", time: "2m 05s" },
  { kind: "link", id: "out", title: "Goes out in v0.4.2", meter: { done: 2, total: 3 } },
];

/** A sheet's Checks fold: the Draft's check, step by step, outside any block. */
const CHECK_ROWS: ReadonlyArray<ProcessSubRow> = [
  { id: "build", glyph: "done", title: "Build", time: "1m 12s" },
  { id: "deploy", glyph: "running", title: "Deploy" },
  { id: "health", glyph: "waiting", title: "Health check" },
];

export default defineKitSection({
  id: "process-steps",
  title: "ProcessSteps",
  purpose:
    "A Zerops process's steps as Zerops runs them: each step's glyph and words, its time at the end; compact inside a card of results; a piece of work's process block, who does each step and the person's own; the block's rows on their own.",
  group: "Chosen",
  kind: "Feedback",
  source: "apps/web/src/components/zerops/primitives/ProcessSteps.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock
        note="Each step's glyph and words, its time at the end."
        title="Under way, failed and compact"
      >
        <SpecimenGrid size="lg">
          <Specimen label="steps" note="Steps under way">
            <div className="w-full max-w-[28rem]">
              <ProcessSteps steps={STEPS} />
            </div>
          </Specimen>
          <Specimen label="steps" note="A step that failed">
            <div className="w-full max-w-[28rem]">
              <ProcessSteps steps={FAILED} />
            </div>
          </Specimen>
          <Specimen label='density="compact" steps' note="Inside a card of results">
            <div className="w-full max-w-[28rem]">
              <ProcessSteps density="compact" steps={STEPS} />
            </div>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock
        note="The steps of the stop a piece of work stands at, each with who does it; the person's step is a block on the attention ground."
        title='density="block"'
      >
        <SpecimenGrid size="lg">
          <Specimen label="person" note="A Draft to accept">
            <div className="w-full max-w-[36rem]">
              <ProcessSteps current={1} density="block" steps={PROCESS_BLOCK_DRAFT} />
            </div>
          </Specimen>
          <Specimen label="rows" note="A row that waits opens in place">
            <div className="w-full max-w-[36rem]">
              <ProcessSteps current={0} density="block" steps={PROCESS_BLOCK_ROWS} />
            </div>
          </Specimen>
          <Specimen label="named" note="What the indicator above the composer counts">
            <div className="w-full max-w-[36rem]">
              <ProcessSteps current={1} density="block" named steps={PROCESS_BLOCK_DRAFT} />
            </div>
          </Specimen>
          <Specimen label="link" note="What comes after a finished process">
            <div className="w-full max-w-[36rem]">
              <ProcessSteps current={1} density="block" steps={PROCESS_BLOCK_AFTER} />
            </div>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock
        note="The block's rows with no block around them, where a list of results stands in a sheet's fold."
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
