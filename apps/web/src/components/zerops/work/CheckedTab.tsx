import type { ReactNode } from "react";

import { EmptyState } from "~/components/ui/empty";

export function CheckedTab({ children }: { readonly children: ReactNode }) {
  return children ?? <EmptyState size="line">Nothing checked yet</EmptyState>;
}
