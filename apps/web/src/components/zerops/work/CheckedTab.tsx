import type { ComponentProps } from "react";

import { EmptyState } from "~/components/ui/empty";

import { WorkList } from "./WorkList";

export function CheckedTab(props: ComponentProps<typeof WorkList>) {
  return props.rows.length === 0 ? (
    <EmptyState size="line">Nothing checked yet</EmptyState>
  ) : (
    <WorkList {...props} />
  );
}
