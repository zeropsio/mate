/**
 * What an open Sites popover shows (`SitesPopovers.tsx`): a place's addresses, a Mate's next release. Loaded when a popover first opens.
 */
import { ArrowUpRightIcon, CheckIcon, CopyIcon } from "lucide-react";
import { useState, type KeyboardEvent } from "react";

import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";

import { Button } from "../../ui/button";
import { Loading } from "../../ui/loading";
import { RealName } from "../../ui/real-name";
import { Row } from "../../ui/row";
import { Text } from "../../ui/text";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useApplicationAddresses } from "../system/useApplicationAddresses";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import { MateNextReleaseBody, useNextReleaseLinks } from "./NextReleaseLinks";

const COPIED_MS = 1_200;

export function MateSitesOpen({
  groupId,
  mateProjectId,
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
}) {
  return (
    <div className="max-w-96">
      <MateNextReleaseBody groupId={groupId} links={useNextReleaseLinks(groupId, mateProjectId)} />
    </div>
  );
}

export function SitesList({
  groupId,
  projectId,
}: {
  readonly groupId: string;
  readonly projectId: string;
}) {
  const application = useApplicationPlaces(groupId);
  const { addresses, read } = useApplicationAddresses(groupId, application);
  const [copiedKey, setCopiedKey] = useState<string | undefined>(undefined);
  // Copied is said only once the clipboard took it; a refused write says nothing.
  const { copyToClipboard, isCopied } = useCopyToClipboard<string>({
    timeout: COPIED_MS,
    target: "address",
    onCopy: setCopiedKey,
  });
  const copy = (address: AppAddress) => copyToClipboard(address.url, address.key);
  const copied = isCopied ? copiedKey : undefined;
  // Only open addresses: a sleeping one is a change's, which belongs to its task, where the
  // Browser wakes it (`usePreviewWake`); a plain link here would open a dead tab.
  const listed = addresses.filter(
    (address) => address.open && address.mate === undefined && address.projectId === projectId,
  );
  if (listed.length === 0)
    return read === "reading" ? (
      <div className="p-2.5" data-zerops-surface="sidebar-project-sites-reading">
        <Loading className="flex h-6 items-center" label="Addresses" quiet shape="line" />
      </div>
    ) : (
      <Text className="p-2.5" render={<p />} variant="note">
        No public address yet
      </Text>
    );
  return (
    <div className="flex max-h-[min(70vh,32rem)] flex-col overflow-y-auto p-1">
      {listed.map((address) => (
        <SitesLinkRow
          address={address}
          done={copied === address.key}
          key={address.key}
          onCopy={() => {
            copy(address);
          }}
        />
      ))}
    </div>
  );
}

function copyOnKey(event: KeyboardEvent<HTMLElement>, onCopy: () => void) {
  const plain = !event.metaKey && !event.ctrlKey && !event.altKey;
  const selected = window.getSelection?.()?.toString() ?? "";
  const copyKey =
    event.key.toLowerCase() === "c" &&
    (plain || ((event.metaKey || event.ctrlKey) && selected === ""));
  if (!copyKey) return;
  event.preventDefault();
  onCopy();
}

/** An address's row: its tab name and host, opening in a new tab; its copy button on its end. */
function SitesLinkRow({
  address,
  done,
  onCopy,
}: {
  readonly address: AppAddress;
  readonly done: boolean;
  readonly onCopy: () => void;
}) {
  return (
    <div className="group/link relative" data-copied={done ? "" : undefined}>
      <Row
        data-sites-nav=""
        data-zerops-surface="sidebar-project-sites-link"
        lead={<ArrowUpRightIcon aria-hidden="true" />}
        meta={<span aria-hidden="true" className="block w-6" />}
        onKeyDown={(event) => {
          copyOnKey(event, onCopy);
        }}
        pressable
        render={<a href={address.url} rel="noreferrer" target="_blank" />}
        size="xs"
        title={
          <>
            <span className="me-2 inline-block max-w-[45%] truncate align-top font-medium text-foreground">
              <RealName>{address.tab}</RealName>
            </span>
            <span className="font-normal text-muted-foreground">{address.host}</span>
          </>
        }
      />
      <span className="absolute top-1/2 right-2 inline-flex -translate-y-1/2 opacity-0 transition-opacity duration-150 ease-out-strong group-focus-within/link:opacity-100 group-hover/link:opacity-100 group-data-copied/link:opacity-100 pointer-coarse:opacity-100">
        <Button
          aria-label={`Copy ${address.host}`}
          data-zerops-surface="sidebar-project-sites-copy"
          onClick={onCopy}
          size={done ? "xs" : "icon-xs"}
          tabIndex={-1}
          variant="ghost-muted"
        >
          {done ? (
            <>
              <CheckIcon aria-hidden="true" />
              Copied
            </>
          ) : (
            <CopyIcon aria-hidden="true" />
          )}
        </Button>
      </span>
    </div>
  );
}
