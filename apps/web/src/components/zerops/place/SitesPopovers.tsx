/**
 * The project page's Sites popovers: the whole project's (`All sites`), one place's and one Mate's.
 * Each lists the addresses `useApplicationAddresses` reads for the project, grouped by where they
 * run, each opening in a new tab and copying on its button or on `c`. They are read when opened.
 */
import { ArrowUpRightIcon, CheckIcon, CopyIcon } from "lucide-react";
import { useState, type KeyboardEvent, type ReactElement, type ReactNode } from "react";

import { isListed, type AppAddress } from "@t3tools/client-runtime/zerops/placeAddresses";

import { Button } from "../../ui/button";
import { Loading } from "../../ui/loading";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { RealName } from "../../ui/real-name";
import { Row } from "../../ui/row";
import { Text } from "../../ui/text";
import { useApplicationAddresses } from "../system/useApplicationAddresses";
import { useApplicationPlaces } from "../system/useApplicationPlaces";

const COPIED_MS = 1_200;

/** Which of the project's addresses a popover lists. */
type Narrow =
  | { readonly kind: "all" }
  | { readonly kind: "place"; readonly projectId: string }
  | { readonly kind: "mate"; readonly mateProjectId: string };

/** Every address of the project, grouped by where it runs. */
export function ApplicationSites({
  groupId,
  name,
  trigger,
  children,
}: {
  readonly groupId: string;
  readonly name: string;
  readonly trigger: ReactElement;
  readonly children: ReactNode;
}) {
  return (
    <SitesPopover
      groupId={groupId}
      label={`Sites of ${name}`}
      narrow={{ kind: "all" }}
      surface="project-sites"
      trigger={trigger}
    >
      {children}
    </SitesPopover>
  );
}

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
  return (
    <SitesPopover
      groupId={groupId}
      label={`Sites of ${name}`}
      narrow={{ kind: "place", projectId }}
      surface="place-sites"
      trigger={trigger}
    >
      {children}
    </SitesPopover>
  );
}

/** One Mate's own Drafts and Preview. */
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
  return (
    <SitesPopover
      groupId={groupId}
      label={`Sites of ${name}`}
      narrow={{ kind: "mate", mateProjectId }}
      surface="mate-sites"
      trigger={trigger}
    >
      {children}
    </SitesPopover>
  );
}

function SitesPopover({
  groupId,
  narrow,
  surface,
  label,
  trigger,
  children,
}: {
  readonly groupId: string;
  readonly narrow: Narrow;
  readonly surface: string;
  readonly label: string;
  readonly trigger: ReactElement;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger render={trigger}>{children}</PopoverTrigger>
      <PopoverPopup
        align="end"
        aria-label={label}
        collisionPadding={8}
        data-zerops-surface={surface}
        padding="none"
        side="bottom"
        sideOffset={6}
        width="lg"
      >
        {open ? <SitesList groupId={groupId} narrow={narrow} /> : null}
      </PopoverPopup>
    </Popover>
  );
}

/** Where an address runs, as its section says it. */
function sectionOf(address: AppAddress): { readonly key: string; readonly title: string } {
  if (address.mate !== undefined)
    return { key: `mate:${address.mate.projectId}`, title: address.mate.name };
  if (address.place === "production") return { key: "production", title: "Production" };
  return { key: `stage:${address.projectId ?? ""}`, title: "Stage" };
}

function narrowed(addresses: ReadonlyArray<AppAddress>, narrow: Narrow) {
  return addresses.filter((address) => {
    if (!isListed(address)) return false;
    if (narrow.kind === "all") return true;
    if (narrow.kind === "mate") return address.mate?.projectId === narrow.mateProjectId;
    return address.mate === undefined && address.projectId === narrow.projectId;
  });
}

function SitesList({ groupId, narrow }: { readonly groupId: string; readonly narrow: Narrow }) {
  const application = useApplicationPlaces(groupId);
  const { addresses, read } = useApplicationAddresses(groupId, application);
  const [copied, setCopied] = useState<string | undefined>(undefined);
  const copy = (address: AppAddress) => {
    // Copied is said only once the clipboard took it; a refused write says nothing.
    navigator.clipboard?.writeText(address.url).then(
      () => {
        setCopied(address.key);
        setTimeout(() => {
          setCopied((current) => (current === address.key ? undefined : current));
        }, COPIED_MS);
      },
      () => undefined,
    );
  };
  const listed = narrowed(addresses, narrow);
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
  const sections = new Map<string, { title: string; rows: AppAddress[] }>();
  for (const address of listed) {
    const { key, title } = sectionOf(address);
    const section = sections.get(key) ?? { title, rows: [] };
    section.rows.push(address);
    sections.set(key, section);
  }
  return (
    <div className="flex max-h-[min(70vh,32rem)] flex-col overflow-y-auto p-1">
      {[...sections].map(([key, section]) => (
        <section data-sites-section={key} key={key}>
          {narrow.kind === "all" ? (
            <div className="sticky top-0 z-1 flex items-center gap-0.5 bg-popover">
              <Row
                className="flex-1"
                data-zerops-surface="sidebar-project-sites-place"
                size="xs"
                title={section.title}
              />
            </div>
          ) : null}
          {section.rows.map((address) => (
            <SitesLinkRow
              address={address}
              done={copied === address.key}
              key={address.key}
              onCopy={() => {
                copy(address);
              }}
            />
          ))}
        </section>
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
