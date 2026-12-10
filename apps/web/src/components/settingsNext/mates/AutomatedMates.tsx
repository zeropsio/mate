import { PlusIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";

const AUTOMATION_SETTINGS = "Settings › Automation";

export function AutomationSettingsLink({ render }: { readonly render: ReactElement }) {
  return <InlineButton render={render}>{AUTOMATION_SETTINGS}</InlineButton>;
}

export function AutomatedMates({
  count,
  rows,
  add,
  organization,
  automationLink,
}: {
  readonly count: number;
  readonly rows: ReactNode;
  readonly add?: (() => void) | undefined;
  readonly organization?: string | undefined;
  readonly automationLink?: ReactElement | undefined;
}) {
  return (
    <Section
      title="Automated Mates"
      count={count > 0 ? count : undefined}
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
        <Card variant="slot" size="sm">
          <Text render={<p />} variant="description">
            <Text variant="heading">None yet</Text> · They take the Board’s Ready tasks by
            themselves.
          </Text>
        </Card>
      ) : (
        <Card size="rows">
          <List>{rows}</List>
        </Card>
      )}
      {count > 0 && (
        <Text className="px-1" render={<p />} variant="remark">
          What they may spend is set for{" "}
          {organization === undefined ? "the organization" : `all of ${organization}`} in{" "}
          {automationLink ?? AUTOMATION_SETTINGS}.
        </Text>
      )}
    </Section>
  );
}
