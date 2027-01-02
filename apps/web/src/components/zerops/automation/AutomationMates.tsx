/**
 * The Mates that take a project's tasks by themselves, on its Automation page: the same rows the
 * project page draws (`AutomatedMateRows`), one still being made included, and *Add* at the head.
 * With none, one dashed row: two empty seats, "None yet" or how many tasks wait, and *Add Mates*,
 * the ink's own press once the organization holds the key they run on.
 */
import { PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { PageRow } from "~/components/settingsNext/pageRows";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";

import { AutomatedMatesCard } from "../project/ProjectMateRows";
import { AutomationHelp } from "../project/projectHelp";
import { AUTOMATION_WORDS } from "./automationWords";
import { EmptyFaces } from "./marks";
import type { ProjectAutomationRead } from "./useProjectAutomation";

export function AutomationMates({
  groupId,
  automation,
}: {
  readonly groupId: string;
  readonly automation: ProjectAutomationRead;
}) {
  const { mates = 0, mateKeys } = automation;
  return (
    <AutomationMatesView
      addOffer={automation.addMatesOffer}
      count={mates}
      keySet={automation.key === "set"}
      onAdd={automation.addMates}
      rows={
        mateKeys === undefined || mateKeys.size === 0 ? null : (
          <AutomatedMatesCard groupId={groupId} keys={mateKeys} label={AUTOMATION_WORDS.mates} />
        )
      }
      waiting={automation.waiting}
    />
  );
}

export function AutomationMatesView({
  count,
  waiting,
  keySet,
  addOffer,
  onAdd,
  rows,
}: {
  /** How many automated Mates HQ lists. */
  readonly count: number;
  /** Tasks waiting for a Mate, as HQ counts them. */
  readonly waiting: number;
  /** The organization holds the key they run on: adding them is the one way on. */
  readonly keySet: boolean;
  /** Whether HQ offers the reader to add them: refused, no press; not read yet, its room held. */
  readonly addOffer: ProjectAutomationRead["addMatesOffer"];
  /** Their dialog. */
  readonly onAdd: () => void;
  /** Their rows, while there are any. */
  readonly rows: ReactNode;
}) {
  return (
    <Section
      action={
        count === 0 || addOffer.kind === "refused" ? undefined : (
          <Button
            disabled={addOffer.kind === "unknown" || addOffer.kind === "unreadable"}
            onClick={onAdd}
            size="sm"
            variant="secondary"
          >
            <PlusIcon aria-hidden="true" />
            {AUTOMATION_WORDS.add}
          </Button>
        )
      }
      count={count > 1 ? count : undefined}
      data-zerops-surface="automation-mates"
      help={<AutomationHelp />}
      title={AUTOMATION_WORDS.mates}
    >
      {count === 0 ? (
        <Card variant="slot">
          <PageRow
            end={
              addOffer.kind === "refused" ? undefined : (
                <Button
                  disabled={addOffer.kind === "unknown" || addOffer.kind === "unreadable"}
                  onClick={onAdd}
                  size="sm"
                  variant={keySet ? "primary" : "secondary"}
                >
                  {AUTOMATION_WORDS.addMates}
                </Button>
              )
            }
            title={
              <span className="flex min-w-0 items-center gap-4">
                <EmptyFaces />
                <Text render={<span />} variant="description">
                  {waiting > 0 ? AUTOMATION_WORDS.tasksWait(waiting) : AUTOMATION_WORDS.noneYet}
                </Text>
              </span>
            }
          />
        </Card>
      ) : (
        rows
      )}
    </Section>
  );
}
