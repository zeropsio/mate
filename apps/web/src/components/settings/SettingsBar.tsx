/**
 * The bar over every page behind the capsule: whose page it is, the way between that room's pages,
 * and at its end the page's own presses (`SettingsBarEnd`). The page's name stands here alone, so
 * no page repeats it as a heading.
 */
import { Link, useLocation } from "@tanstack/react-router";
import {
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { mayReadBilling } from "@t3tools/client-runtime/zerops/billingAccess";
import { zeropsAccountDisplay } from "@t3tools/client-runtime/zerops";

import { isElectron } from "~/env";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useViewerCalled } from "~/zerops/useZeropsMateOwners";

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { PlaceSwitch, PlaceSwitchItem } from "../ui/place-switch";
import { Text } from "../ui/text";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { OrganizationMark } from "../zerops/OrganizationMark";
import { PersonAvatar } from "../zerops/primitives";
import {
  settingsPlaceOf,
  settingsRoomPages,
  type SettingsPage,
  type SettingsPagePath,
  type SettingsRoomId,
} from "./settingsRooms";

const BarEndContext = createContext<HTMLElement | null>(null);

/** A page's own presses, drawn at the end of the bar over it. */
export function SettingsBarEnd({ children }: { readonly children: ReactNode }) {
  const end = useContext(BarEndContext);
  return end === null ? null : createPortal(children, end);
}

/** Whether the reader only reads this page: its organization's owners and admins change it. */
export function useSettingsViewOnly(): boolean {
  const pathname = useLocation({ select: (location) => location.pathname });
  const organization = useZeropsSessionOptional()?.activeOrganization ?? null;
  const place = settingsPlaceOf(pathname);
  return (
    place?.page.adminsChange === true &&
    organization !== null &&
    organization.roleCode !== undefined &&
    !mayReadBilling(organization.roleCode)
  );
}

export interface SettingsBarViewProps {
  readonly room: SettingsRoomId;
  /** Whose pages these are: the organization's name, or You. */
  readonly owner: string;
  /** The person, before the pages of their own; none while nobody is known. */
  readonly person: { readonly name: string; readonly picture: string | null } | null;
  readonly pages: ReadonlyArray<SettingsPage>;
  /** The page open now; none on an address that is no page. */
  readonly current: SettingsPagePath | null;
  readonly viewOnly: boolean;
  /** The page's own presses. */
  readonly end?: ReactNode;
}

/** The bar itself. */
export function SettingsBarView({
  room,
  owner,
  person,
  pages,
  current,
  viewOnly,
  end,
}: SettingsBarViewProps) {
  const pagesRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const scroll = pagesRef.current;
    const open = scroll?.querySelector<HTMLElement>("[aria-current=page]");
    if (scroll === null || open == null) return;
    const [room, page] = [scroll.getBoundingClientRect(), open.getBoundingClientRect()];
    scroll.scrollLeft += page.left - room.left - (room.width - page.width) / 2;
  }, [current, pages.length]);
  return (
    <WorkspacePageHeader electron={isElectron}>
      <div className="flex w-full min-w-0 items-center gap-4" data-zerops-surface="settings-bar">
        <span className="flex min-w-0 flex-none items-center gap-2 max-sm:hidden">
          {room === "organization" ? (
            <OrganizationMark name={owner} size="md" />
          ) : person === null ? null : (
            <PersonAvatar name={person.name} picture={person.picture} size={24} />
          )}
          <span className="grid max-w-40">
            <Text truncate variant="headline">
              {owner}
            </Text>
          </span>
        </span>
        {/* On a phone the room's pages scroll sideways under the bar's own edge, the open one in
            view. */}
        <div className="scrollbar-none min-w-0 overflow-x-auto p-px" ref={pagesRef}>
          <PlaceSwitch label={owner}>
            {pages.map((page) => (
              <Button
                aria-current={current === page.to ? "page" : undefined}
                className="group/place"
                key={page.to}
                render={<Link to={page.to} />}
                variant="bare"
              >
                <PlaceSwitchItem raised={current === page.to}>{page.label}</PlaceSwitchItem>
              </Button>
            ))}
          </PlaceSwitch>
        </div>
        <span className="ms-auto flex flex-none items-center gap-1.5">
          {end}
          {viewOnly ? <Badge>View only</Badge> : null}
        </span>
      </div>
    </WorkspacePageHeader>
  );
}

/** A page under its bar. */
export function SettingsFrame({ children }: { readonly children: ReactNode }) {
  const [end, setEnd] = useState<HTMLElement | null>(null);
  const pathname = useLocation({ select: (location) => location.pathname });
  const session = useZeropsSessionOptional();
  const called = useViewerCalled();
  const viewOnly = useSettingsViewOnly();
  const organization = session?.activeOrganization ?? null;
  const user = session?.status === "signed-in" ? session.user : null;
  const place = settingsPlaceOf(pathname);
  const room = place?.room ?? "you";
  const account = user === null ? null : zeropsAccountDisplay(user, called);
  return (
    <BarEndContext value={end}>
      <SettingsBarView
        current={place?.page.to ?? null}
        end={<span className="contents" ref={setEnd} />}
        owner={room === "organization" ? (organization?.name ?? "Organization") : "You"}
        pages={settingsRoomPages(room, {
          withOrganization: organization !== null,
          administers: mayReadBilling(organization?.roleCode),
        })}
        person={
          account === null
            ? null
            : { name: account.fullName ?? account.name, picture: account.avatarUrl }
        }
        room={room}
        viewOnly={viewOnly}
      />
      {children}
    </BarEndContext>
  );
}
