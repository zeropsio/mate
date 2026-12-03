import type { ReactNode } from "react";

import { EmptyState } from "~/components/ui/empty";

export function WorkingOnTab({ children }: { readonly children: ReactNode }) {
  return children ?? <EmptyState size="line">Nothing in progress</EmptyState>;
}
