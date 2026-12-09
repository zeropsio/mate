import { ClipboardListIcon, GitPullRequestIcon, RocketIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { StepCard } from "~/components/ui/step-card";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

export default defineKitSection({
  id: "step-card",
  title: "Step card",
  purpose:
    "A page's one next step, above everything: what is broken in a failed card with its fix, or the next good step in a wash with its icon. Its press is the page's one primary button and repeats the title's verb.",
  group: "Chosen",
  kind: "Actions",
  source: "apps/web/src/components/ui/step-card.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock title="Kinds">
        <SpecimenGrid size="lg">
          <Specimen label="failing" note="a failed card, a danger dot, the fix">
            <StepCard
              action={<Button size="sm">Ask Gael to fix it</Button>}
              failing
              title="Production’s deploy failed"
              why="Production couldn't deploy v1.0.7, so v1.0.6 still runs."
            />
          </Specimen>
          <Specimen label="release" note="the next good step, in a wash">
            <StepCard
              action={<Button size="sm">Release v0.1.5</Button>}
              icon={RocketIcon}
              title="Release v0.1.5: it is ready to go live"
              why="It brings #16 Show the current year in the footer's copyright line."
            />
          </Specimen>
          <Specimen label="ready" note="a change to try">
            <StepCard
              action={<Button size="sm">Open #4</Button>}
              icon={GitPullRequestIcon}
              title="Open #4: it is ready to try"
              why="Redesign the Kanban board."
            />
          </Specimen>
          <Specimen label="board" note="a task that waits, without a line">
            <StepCard
              action={<Button size="sm">Open task</Button>}
              icon={ClipboardListIcon}
              title="Open “Add a 404 page”: it waits on you"
            />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
