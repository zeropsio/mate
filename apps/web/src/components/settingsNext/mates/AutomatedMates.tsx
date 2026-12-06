import { ChevronRightIcon, PlusIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";

import { MateSettingRow } from "./MatesView";

export function AutomatedMates({
  count,
  rows,
  add,
  automationLink,
}: {
  readonly count: number;
  readonly rows: ReactNode;
  readonly add?: (() => void) | undefined;
  readonly automationLink?: ReactNode;
}) {
  return (
    <Section
      title="Automated Mates"
      count={count}
      actionWraps
      action={
        add && (
          <Button size="sm" variant="secondary" onClick={add}>
            <PlusIcon aria-hidden="true" /> Add an automated Mate
          </Button>
        )
      }
    >
      {count === 0 ? (
        <Card variant="slot" size="rows">
          <MateSettingRow title="No automated Mates yet." />
        </Card>
      ) : (
        <Card size="rows">
          <List>{rows}</List>
        </Card>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1">
        <Text variant="remark">They take the Board’s Ready tasks by themselves.</Text>
        {automationLink}
      </div>
    </Section>
  );
}

export function AutomationSettingsLink({ render }: { readonly render: ReactElement }) {
  return (
    <Button size="xs" variant="ghost-muted" render={render}>
      Settings › Automation <ChevronRightIcon aria-hidden="true" />
    </Button>
  );
}
