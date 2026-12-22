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

/** A service by what it is, as the mark that leads its row: the Vault's and the Data page's. */
export function ServiceKindTile({ kind }: { readonly kind: VaultServiceKind }) {
  const Mark = KIND_MARK[kind];
  return (
    <LogoTile>
      <Mark />
    </LogoTile>
  );
}
