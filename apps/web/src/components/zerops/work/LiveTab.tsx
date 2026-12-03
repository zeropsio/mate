import type { ReactNode } from "react";

import { EmptyState } from "~/components/ui/empty";

export function LiveTab({ children }: { readonly children: ReactNode }) {
  return children ?? <EmptyState size="line">Nothing live yet</EmptyState>;
}
