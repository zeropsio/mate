import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";

import { MateRows } from "./MatesView";

export function AutomatedMates({
  rows,
  add,
  organization,
}: {
  readonly rows: ReadonlyArray<ReactNode>;
  readonly add?: (() => void) | undefined;
  readonly organization?: string | undefined;
}) {
  return (
    <Section
      className="@container"
      title="Automated Mates"
      line={`They run on ${organization ?? "the organization"}’s key, with nobody signed in`}
      action={
        add && (
          <Button size="sm" variant="secondary" onClick={add}>
            Add…
          </Button>
        )
      }
    >
      {rows.length === 0 ? (
        <Card variant="slot" size="sm">
          <Text render={<p />} variant="heading">
            No automated Mates yet
          </Text>
        </Card>
      ) : (
        <MateRows kind="automated">{rows}</MateRows>
      )}
    </Section>
  );
}
