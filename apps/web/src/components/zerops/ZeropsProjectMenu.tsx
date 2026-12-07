import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { StopPublicAccessStatus } from "./StopPublicAccess";
/**
 * The quiet actions on the projects screen — a Mate's, an environment's, a
 * project's. One trigger, a short menu: the environment's public access
 * first, as a group, when the caller knows it; then the actions. What each
 * action does belongs to the caller.
 */
import type { ZeropsRouteOffer } from "@t3tools/client-runtime/zerops";
import { EllipsisIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../ui/button";
import { Menu, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { MenuItemWithWhy } from "./MenuItemWithWhy";
import { ZeropsRouteMenuItems } from "./ZeropsPublicRoutes";

export interface ZeropsMenuAction {
  readonly id: string;
  readonly label: string;
  readonly onSelect: () => void;
  /** Shown but not clickable — e.g. a check already running. */
  readonly disabled?: boolean;
  /** A verb that takes something away for good: drawn in red, last, a line apart. */
  readonly variant?: "destructive";
  /** Why the verb is offered, where its label alone does not say: its tooltip. */
  readonly why?: string;
}

/** A line between two groups of actions — the quick ones above, the quiet ones below. */
export interface ZeropsMenuSeparator {
  readonly id: string;
  readonly separator: true;
}

export type ZeropsMenuEntry = ZeropsMenuAction | ZeropsMenuSeparator;

export function ZeropsProjectMenu({
  label,
  projectId,
  actions,
  onEnableRoute,
  enablingServiceId,
}: {
  /** What the trigger is for, read by assistive tech. */
  readonly label: string;
  /** The project whose addresses the menu lists; without one it lists none. */
  readonly projectId?: string | undefined;
  readonly actions: ReadonlyArray<ZeropsMenuEntry>;
  readonly onEnableRoute?: (offer: ZeropsRouteOffer) => void;
  readonly enablingServiceId?: string | null;
}): ReactNode {
  const publicAccess = usePlaceAddresses(projectId);
  const routes = publicAccess.bound
    ? publicAccess.addresses.filter(({ state }) => state === "live")
    : undefined;
  const offers = publicAccess.addresses.filter(({ state }) => state === "off");
  if (actions.length === 0 && routes === undefined && projectId === undefined) return null;
  return (
    <Menu>
      <MenuTrigger render={<Button aria-label={label} size="icon-md" variant="ghost" />}>
        <EllipsisIcon className="size-4" />
      </MenuTrigger>
      <MenuPopup align="end" width="fit">
        <StopPublicAccessStatus access={publicAccess} />
        {routes === undefined ||
        (publicAccess.bound && publicAccess.state !== "ready" && routes.length === 0) ? null : (
          <ZeropsRouteMenuItems
            enablingServiceId={enablingServiceId ?? null}
            offers={offers}
            routes={routes}
            {...(onEnableRoute === undefined ? {} : { onEnable: onEnableRoute })}
          />
        )}
        {routes !== undefined && actions.length > 0 ? <MenuSeparator /> : null}
        {actions.map((entry) =>
          "separator" in entry ? (
            <MenuSeparator key={entry.id} />
          ) : (
            <MenuItemWithWhy
              key={entry.id}
              disabled={entry.disabled === true}
              label={entry.label}
              onClick={entry.onSelect}
              variant={entry.variant ?? "default"}
              why={entry.why}
            />
          ),
        )}
      </MenuPopup>
    </Menu>
  );
}
