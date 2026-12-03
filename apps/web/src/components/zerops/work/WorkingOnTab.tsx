import type { ComponentProps } from "react";

import { EmptyState } from "~/components/ui/empty";
import { Text } from "~/components/ui/text";

import { WorkList } from "./WorkList";

export function WorkingOnTab({
  notStarted,
  rows,
  waits = 0,
  ...context
}: ComponentProps<typeof WorkList> & {
  readonly notStarted: ComponentProps<typeof WorkList>["rows"];
}) {
  return (
    <>
      {rows.length === 0 ? (
        <EmptyState size="line">Nothing in progress</EmptyState>
      ) : (
        <WorkList {...context} rows={rows} waits={waits} />
      )}
      {notStarted.length > 0 ? (
        <section className="mt-3">
          <Text className="px-2.5 py-1" render={<h2 />} variant="label">
            Not started
          </Text>
          <WorkList {...context} rows={notStarted} />
        </section>
      ) : null}
    </>
  );
}
