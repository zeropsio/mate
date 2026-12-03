import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { ChevronLeftIcon, RotateCwIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";

import { PreviewAddressTools, type PreviewLocation } from "./PreviewFoot";

export function PreviewBar({
  address,
  back,
  fullPage,
  version,
  onReload,
}: {
  readonly address: AppAddress | undefined;
  readonly back: { readonly label: string; readonly go: () => void; readonly number?: number };
  readonly fullPage: PreviewLocation;
  readonly version?: string | undefined;
  readonly onReload: () => void;
}) {
  const backLabel = back.number === undefined ? back.label : `${back.label} #${back.number}`;
  return (
    <div className="flex min-w-0 shrink-0 items-center gap-1 border-b border-border px-1 py-1">
      <Button
        aria-label={`Back to ${backLabel}`}
        className="min-w-0 shrink"
        onClick={back.go}
        size="sm"
        title={backLabel}
        variant="ghost-muted"
      >
        <ChevronLeftIcon aria-hidden="true" />
        <span className="truncate">{back.label}</span>
        {back.number === undefined ? null : <span className="shrink-0">#{back.number}</span>}
      </Button>
      {version ? (
        <Text className="min-w-0 flex-1" title={version} truncate variant="meta">
          {version}
        </Text>
      ) : null}
      <Button
        aria-label="Reload"
        className="ms-auto"
        disabled={address === undefined}
        onClick={onReload}
        size="icon-sm"
        title="Reload"
        variant="ghost-muted"
      >
        <RotateCwIcon aria-hidden="true" />
      </Button>
      <PreviewAddressTools address={address} fullPage={fullPage} />
    </div>
  );
}
