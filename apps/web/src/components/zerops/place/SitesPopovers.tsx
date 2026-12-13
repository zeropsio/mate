/**
 * The project page's Sites popovers: one place's and one Mate's. A place's lists the addresses
 * `useApplicationAddresses` reads for the project where it runs, each opening in a new tab and
 * copying on its button or on `c`. A Mate's shows its next release (`MateNextReleaseBody`). They
 * are read when opened.
 */
import { ArrowUpRightIcon, CheckIcon, CopyIcon } from "lucide-react";
import { useState, type KeyboardEvent, type ReactElement, type ReactNode } from "react";

import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";

import { Button } from "../../ui/button";
import { Loading } from "../../ui/loading";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { RealName } from "../../ui/real-name";
import { Row } from "../../ui/row";
import { Text } from "../../ui/text";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useApplicationAddresses } from "../system/useApplicationAddresses";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import { MateNextReleaseBody, useNextReleaseLinks } from "./NextReleaseLinks";

const COPIED_MS = 1_200;

/** One place's addresses: production, or the stage on this Zerops project. */
export function PlaceSites({
  groupId,
  projectId,
  name,
  trigger,
  children,
}: {
  readonly groupId: string;
  readonly projectId: string;
  readonly name: string;
  readonly trigger: ReactElement;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger render={trigger}>{children}</PopoverTrigger>
      <PopoverPopup
        align="end"
        aria-label={`Sites of ${name}`}
        collisionPadding={8}
        data-zerops-surface="place-sites"
        padding="none"
        side="bottom"
        sideOffset={6}
        width="lg"
      >
        {open ? <SitesList groupId={groupId} projectId={projectId} /> : null}
      </PopoverPopup>
    </Popover>
  );
}

/** One Mate's one link: the next release. */
export function MateSites({
  groupId,
  mateProjectId,
  name,
  trigger,
  children,
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
  readonly name: string;
  readonly trigger: ReactElement;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger render={trigger}>{children}</PopoverTrigger>
      <PopoverPopup
        align="end"
        aria-label={`Sites of ${name}`}
        collisionPadding={8}
        data-zerops-surface="mate-sites"
        padding="compact"
        side="bottom"
        sideOffset={6}
      >
        {open ? <MateSitesOpen groupId={groupId} mateProjectId={mateProjectId} /> : null}
      </PopoverPopup>
    </Popover>
  );
}

function MateSitesOpen({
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

function SitesList({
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
