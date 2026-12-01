/**
 * A place's row on the project page and its parts — its state, an address, the press that manages
 * its addresses — shared by the Publishing section's places and its Previews.
 */
import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon, ChevronRightIcon, CircleAlertIcon, Settings2Icon } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button, InlineButton } from "~/components/ui/button";
import { LogoTile } from "~/components/ui/logo-tile";
import { RealName } from "~/components/ui/real-name";
import { Spinner } from "~/components/ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { useAddressesSheet } from "~/zerops/addressesSheet";
import { useProjectRoleOffers } from "~/zerops/usePlatformCapabilities";
import { useAccountOrgId } from "~/zerops/ZeropsAccountData";

import { hostOf } from "../system/PlaceLine.logic";
import type { PublishStatus } from "./publishing.logic";

/**
 * A place's row: its icon and name (and version), its state, its addresses, its actions; with its
 * project, the whole row opens the place's page, a chevron at its end.
 */
export function PlaceRow({
  icon,
  name,
  version,
  status,
  address,
  actions,
  groupId,
  projectId,
  lead,
  top = false,
}: {
  /** Its parts stand at its top, its address growing down (several lines), not centred. */
  readonly top?: boolean;
  readonly icon?: ReactNode;
  /** In place of the icon: a Mate's face. */
  readonly lead?: ReactNode;
  readonly name: ReactNode;
  readonly version?: string | undefined;
  readonly status?: PublishStatus | undefined;
  readonly address?: ReactNode;
  readonly actions?: ReactNode;
  readonly groupId: string;
  readonly projectId: string | undefined;
}) {
  const opens = projectId !== undefined;
  return (
    <div
      className={cn(
        "relative flex gap-4 px-3 text-body max-sm:flex-wrap max-sm:gap-y-2",
        // A top-standing row (a list of addresses) sits tighter: 8px above and below its lines.
        top ? "items-start py-2" : "min-h-14 items-center py-3",
        opens &&
          "transition-colors duration-150 has-[[data-zerops-place-name]:hover]:bg-item-hover motion-reduce:transition-none",
      )}
      data-zerops-place-row=""
    >
      <div
        className={cn(
          "flex w-45 shrink-0 items-center gap-3 max-sm:w-auto max-sm:min-w-0 max-sm:flex-1",
          top && "h-8",
        )}
      >
        {lead ?? (
          <LogoTile aria-hidden="true" ground="flat">
            {icon}
          </LogoTile>
        )}
        <span className="flex min-w-0 items-baseline gap-1">
          {opens ? (
            <Link
              className="truncate font-medium text-foreground outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring"
              data-zerops-place-name=""
              params={{ groupId, projectId }}
              preload="intent"
              to="/group/$groupId/$projectId"
            >
              {name}
            </Link>
          ) : (
            <span className="truncate font-medium text-foreground" data-zerops-place-name="">
              {name}
            </span>
          )}
          {version === undefined ? null : (
            <span className="shrink-0 font-mono text-caption text-muted-foreground tabular-nums">
              <RealName>{version}</RealName>
            </span>
          )}
        </span>
      </div>
      {/* On a phone its presses stay on the name's line; its state and addresses wrap under it. */}
      <div
        className={cn(
          "flex min-w-0 flex-1 gap-4 max-sm:contents",
          top ? "items-start" : "items-center",
        )}
      >
        {status === undefined ? null : (
          <span
            className={cn(
              "flex w-50 shrink-0 items-center max-sm:order-last max-sm:w-full",
              top && "h-8",
            )}
          >
            <StatusView status={status} />
          </span>
        )}
        {address === undefined || address === null ? null : (
          <span className="min-w-0 flex-1 max-sm:order-last max-sm:basis-full">{address}</span>
        )}
        {actions === undefined || actions === null ? null : (
          <span
            className={cn("relative z-10 ms-auto flex shrink-0 items-center gap-1", top && "h-8")}
          >
            {actions}
          </span>
        )}
      </div>
      {opens ? (
        <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      ) : null}
    </div>
  );
}

/** A state beside a name: a dot and its words, a spinner while it is under way, a red pill down. */
export function StatusView({ status }: { readonly status: PublishStatus }) {
  if (status.alert === true)
    return (
      <span
        className="inline-flex h-5.5 items-center gap-1 rounded-full bg-status-failed-surface ps-1.5 pe-2 text-line text-status-failed-text"
        data-zerops-place-status="alert"
      >
        <CircleAlertIcon aria-hidden="true" className="size-4" />
        {status.text}
      </span>
    );
  if (status.busy === true)
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5 text-body text-foreground">
        <Spinner size="xs" />
        <span className="truncate">{status.text}</span>
      </span>
    );
  return (
    // The dot form takes the size and ink of the words around it.
    <span
      className={cn(
        "inline-flex min-w-0 text-body",
        status.tone === "neutral" ? "text-muted-foreground" : "text-foreground",
      )}
    >
      <Badge data-zerops-place-status={status.tone} dot tone={status.tone}>
        <span className="truncate">{status.text}</span>
      </Badge>
    </span>
  );
}

/** One address: its host in the secondary ink, opening in a new tab (↗). */
export function AddressLink({ url }: { readonly url: string }) {
  const host = hostOf(url);
  return (
    <span className="relative z-10 inline-flex max-w-full min-w-0 text-body">
      <InlineButton
        aria-label={`Open ${host}`}
        data-zerops-place-address=""
        render={<a href={url} rel="noreferrer" target="_blank" />}
        tone="address"
      >
        <span className="truncate">{host}</span>
        <ArrowUpRightIcon aria-hidden="true" />
      </InlineButton>
    </span>
  );
}

/** Opens the place's addresses sheet, where the person may manage them; `undefined` where not. */
export function useManageAddresses(
  groupId: string,
  projectId: string | undefined,
): (() => void) | undefined {
  const orgId = useAccountOrgId();
  const offers = useProjectRoleOffers(projectId ?? "");
  if (orgId === null || projectId === undefined || !offers.manageAddresses) return undefined;
  return () => {
    useAddressesSheet.getState().open({ orgId, projectId, groupId });
  };
}

/** A quiet icon press that opens a place's addresses sheet ("Manage addresses"). */
export function ManageAddresses({
  groupId,
  projectId,
  name,
  variant = "secondary",
}: {
  readonly groupId: string;
  readonly projectId: string;
  readonly name: string;
  /** Bordered on a place's row; quiet in the previews' list. */
  readonly variant?: "secondary" | "ghost-muted";
}) {
  const manage = useManageAddresses(groupId, projectId);
  if (manage === undefined) return null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={`Manage the addresses of ${name}`}
            onClick={manage}
            size="icon-sm"
            variant={variant}
          />
        }
      >
        <Settings2Icon aria-hidden="true" />
      </TooltipTrigger>
      <TooltipPopup side="top">Manage addresses</TooltipPopup>
    </Tooltip>
  );
}
