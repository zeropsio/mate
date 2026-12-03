import type { ReactNode } from "react";

import { EmptyState } from "~/components/ui/empty";

export function MergedTab({ children }: { readonly children: ReactNode }) {
  return children ?? <EmptyState size="line">Nothing waits to go live</EmptyState>;
}
