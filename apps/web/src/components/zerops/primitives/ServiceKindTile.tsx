import type { VaultServiceKind } from "@t3tools/client-runtime/zerops";
import {
  ArrowLeftRightIcon,
  BoxIcon,
  DatabaseIcon,
  HardDriveIcon,
  SearchIcon,
  ZapIcon,
} from "lucide-react";

import { LogoTile } from "~/components/ui/logo-tile";

const KIND_MARK = {
  app: BoxIcon,
  database: DatabaseIcon,
  cache: ZapIcon,
  search: SearchIcon,
  storage: HardDriveIcon,
  messaging: ArrowLeftRightIcon,
} as const;

/**
 * A service by what it is, as the mark that leads its row: the Vault's, the Data page's, and `sm` a
 * release's for a service it creates.
 */
export function ServiceKindTile({
  kind,
  size,
}: {
  readonly kind: VaultServiceKind;
  readonly size?: "sm" | undefined;
}) {
  const Mark = KIND_MARK[kind];
  return (
    <LogoTile size={size}>
      <Mark />
    </LogoTile>
  );
}
