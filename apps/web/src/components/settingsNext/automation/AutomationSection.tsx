import type { ReactNode } from "react";

import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { Row } from "~/components/ui/row";
import { Section, SectionHeader } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { MateFace } from "~/components/zerops/primitives";
import { automatedMateSpent } from "~/components/zerops/project/projectPage.logic";
import {
  ProjectAutomation,
  useAutomatedMatePool,
  type PoolMate,
} from "~/components/zerops/projectAutomation/ProjectAutomation";
import { spendLine } from "~/components/zerops/projectAutomation/taskBoard.logic";
import { useAutomatedSpend } from "~/components/zerops/projects/ProjectSpend";
import { useOrgTaskSource } from "~/zerops/useTaskSourceSettings";

import { settingsSections } from "../settingsNext.logic";
import { automationRows } from "./automation.logic";
import { useSettingsRepositories } from "./useSettingsRepositories";

export function AutomationSection({
  groupId,
  projectName,
}: {
  readonly groupId: string;
  readonly projectName: string | undefined;
}) {
  const repos = useSettingsRepositories(groupId);
  const { mates, complete } = useAutomatedMatePool(groupId);
  const hasMates = mates.length > 0;
  const spend = useAutomatedSpend(groupId, hasMates);
  const { setting } = useOrgTaskSource("hqTaskLimits", hasMates).read;
  return (
    <AutomationSettingsView
      complete={complete}
      budgetLine={setting.state === "known" ? spendLine(setting.held) : undefined}
      mates={mates}
      sources={<ProjectAutomation groupId={groupId} name={projectName} repos={repos} />}
      spend={spend}
    />
  );
}

export function AutomationSettingsView({
  mates,
  complete,
  budgetLine,
  spend,
  sources,
}: {
  readonly mates: ReadonlyArray<PoolMate>;
  readonly complete: boolean;
  readonly budgetLine?: string | undefined;
  readonly spend?: ReadonlyMap<string, number> | undefined;
  readonly sources?: ReactNode;
}) {
  return (
    <div className="grid min-w-0 gap-6" data-zerops-surface="settings-next-automation">
      <SectionHeader
        line={settingsSections.automation.line}
        title={settingsSections.automation.title}
      />
      <Section
        level={3}
        line={budgetLine === undefined ? undefined : `Organization · ${budgetLine}`}
        title="Automated Mates"
      >
        {mates.length > 0 ? (
          <Card size="rows" variant="flat">
            <List>
              {automationRows(mates, spend).map(({ mate, spentUsd }) => (
                <Row
                  key={mate.projectId}
                  lead={<MateFace shape={mate.shape} size={20} state="idle" tint={mate.tint} />}
                  line={spentUsd === undefined ? undefined : automatedMateSpent(spentUsd)}
                  size="sm"
                  title={mate.name}
                />
              ))}
            </List>
          </Card>
        ) : complete ? (
          <Text variant="remark">No automated Mates in this project.</Text>
        ) : (
          <Skeleton aria-label="Reading automated Mates" className="h-11 w-full" />
        )}
      </Section>
      {sources}
    </div>
  );
}
