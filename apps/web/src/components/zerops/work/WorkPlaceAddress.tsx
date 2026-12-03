import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { ArrowUpRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { CopyButton } from "~/components/ui/copy-button";
import { Text } from "~/components/ui/text";

export function WorkPlaceAddress({
  address,
  mark,
  label,
  since,
}: {
  readonly address: AppAddress | undefined;
  readonly mark: ReactNode;
  readonly label: string;
  readonly since?: string | undefined;
}) {
  return (
    <div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2">
        {mark}
        <Text variant="heading">{label}</Text>
        {since === undefined ? null : <Text variant="meta">· since {since}</Text>}
      </div>
      {address === undefined ? null : (
        <div className="flex min-w-0 items-center gap-1">
          <Text className="min-w-0 flex-1 wrap-anywhere" variant="meta">
            {address.host}
          </Text>
          <CopyButton label="the address" value={address.url} />
          <Button
            aria-label={`Open ${address.host} in a new tab`}
            render={<a href={address.url} rel="noreferrer" target="_blank" />}
            size="icon-sm"
            variant="ghost-muted"
          >
            <ArrowUpRightIcon aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}
