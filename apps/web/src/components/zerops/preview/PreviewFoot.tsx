import { Link } from "@tanstack/react-router";
import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { ArrowUpRightIcon, CopyIcon, Maximize2Icon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { CopyButton } from "~/components/ui/copy-button";
import { MenuItem } from "~/components/ui/menu";
import { Text } from "~/components/ui/text";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import type { PreviewRunRequest, previewWindowLocation } from "~/zerops/previewWindowLocation";

export type PreviewLocation = ReturnType<typeof previewWindowLocation> & {
  readonly state?: { readonly previewRunRequest: PreviewRunRequest };
};

export function PreviewAddressTools({
  address,
  copyLink,
  fullPage,
  newTabTitle = "New tab",
}: {
  readonly address: AppAddress | undefined;
  readonly copyLink?: (() => string) | undefined;
  readonly fullPage?: PreviewLocation | undefined;
  readonly newTabTitle?: string | undefined;
}) {
  return (
    <>
      {copyLink === undefined ? (
        <CopyButton label="the address" title="Copy the address" value={address?.url ?? null} />
      ) : (
        <CopyButton label="link" title="Copy link" value={copyLink} />
      )}
      <Button
        aria-disabled={address === undefined || undefined}
        aria-label="New tab"
        render={<a href={address?.url} rel="noreferrer" target="_blank" />}
        size="icon-sm"
        title={newTabTitle}
        variant="ghost-muted"
      >
        <ArrowUpRightIcon aria-hidden="true" />
      </Button>
      {fullPage === undefined ? null : (
        <Button
          aria-label="Full page"
          render={<Link {...fullPage} />}
          size="icon-sm"
          title="Full page"
          variant="ghost-muted"
        >
          <Maximize2Icon aria-hidden="true" />
        </Button>
      )}
    </>
  );
}

export function PreviewAddressMenuItems({
  address,
  copyLink,
}: {
  readonly address: AppAddress | undefined;
  readonly copyLink: () => string;
}) {
  const { copyToClipboard } = useCopyToClipboard({ target: "link", timeout: 0 });
  return (
    <>
      <MenuItem onClick={() => copyToClipboard(copyLink(), undefined)}>
        <CopyIcon aria-hidden="true" />
        Copy link
      </MenuItem>
      <MenuItem
        disabled={address === undefined}
        render={<a href={address?.url} rel="noreferrer" target="_blank" />}
      >
        <ArrowUpRightIcon aria-hidden="true" />
        Open in a new tab
      </MenuItem>
    </>
  );
}

export function PreviewFoot({
  address,
  fullPage,
}: {
  readonly address: AppAddress | undefined;
  readonly fullPage: PreviewLocation | undefined;
}) {
  return (
    <div className="flex items-center border-t border-border bg-background ps-2 pe-1 text-caption text-muted-foreground">
      <Text className="min-w-0 flex-1" title={address?.host} truncate variant="code">
        {address?.host}
      </Text>
      <PreviewAddressTools address={address} fullPage={fullPage} />
    </div>
  );
}
