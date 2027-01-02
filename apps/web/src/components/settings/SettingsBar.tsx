/**
 * The bar over every page behind the capsule: the way between the organization's pages and the
 * person's own, drawn as the app bar's between a project and its Mate; the way between that room's
 * pages, with what the open one is about after their names (`SettingsHelp`); and at its end the
 * page's own presses (`SettingsBarEnd`). The page's name stands here
 * alone, so no page repeats it as a heading. Going among these pages, the raised place slides to
 * where the person pressed and the page fades under it (`pageTransitions.ts`, `settings`).
 */
import { Link, useRouterState } from "@tanstack/react-router";
import {
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { isElectron } from "~/env";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";
import { useMenuPerson } from "~/zerops/menuAccount";
import { useSettingsAhead } from "~/zerops/settingsAhead";

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { PlaceSwitch, PlaceSwitchItem } from "../ui/place-switch";
import { ScrollArea } from "../ui/scroll-area";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { OrganizationMark } from "../zerops/OrganizationMark";
import { PersonAvatar } from "../zerops/primitives";
import { SettingsHelp } from "./SettingsHelp";
import {
  settingsPlaceOf,
  NO_KEYS_HERE,
  SETTINGS_ROOMS,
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

/**
 * The page drawn now. A press changes the address first and the page a moment later; the bar goes
 * with the page, so its raised place is still where it was as the transition takes its start.
 */
const useDrawnPath = (): string =>
  useRouterState({
    select: ({ matches, location }) => matches.at(-1)?.pathname ?? location.pathname,
  });

/** Whether the reader only reads this page: its organization's owners and admins change it. */
export function useSettingsViewOnly(): boolean {
  const pathname = useDrawnPath();
  const person = useMenuPerson();
  return settingsPlaceOf(pathname)?.page.adminsChange === true && person?.onlyReads === true;
}

export interface SettingsBarViewProps {
  readonly room: SettingsRoomId;
  /** Where each room's press goes, its first page; a room the viewer has no page of has none. */
  readonly homes: Readonly<Record<SettingsRoomId, SettingsPagePath | undefined>>;
  /** The organization's name. */
  readonly organization: string;
  readonly organizationPicture: string | null;
  /** The person, on the pages of their own; none while nobody is known. */
  readonly person: { readonly name: string; readonly picture: string | null } | null;
  readonly pages: ReadonlyArray<SettingsPage>;
  /** The page open now; none on an address that is no page. */
  readonly current: SettingsPagePath | null;
  readonly viewOnly: boolean;
  /** The page's own presses. */
  readonly end?: ReactNode;
  /** A page's name is pointed at, or the keyboard stands on it. */
  readonly onPoint?: ((to: SettingsPagePath) => void) | undefined;
}

const ROOMS = ["organization", "you"] as const;
const EVERY_PAGE = ROOMS.flatMap((room) => SETTINGS_ROOMS[room].map(({ to }) => to));

/** The bar itself. */
export function SettingsBarView({
  room,
  homes,
  organization,
  organizationPicture,
  person,
  pages,
  current,
  viewOnly,
  end,
  onPoint,
}: SettingsBarViewProps) {
  /** What scrolls the room's pages where the bar has no room for all of them. */
  const pagesRef = useRef<HTMLDivElement>(null);
  // The open page stands in the middle of the room there is, which the page's own presses take
  // from once they are drawn.
  const drawnRoom = useRef<SettingsRoomId | null>(null);
  useLayoutEffect(() => {
    const scroll = pagesRef.current;
    if (scroll === null) return;
    // Another page of the same room is gone to; a room just drawn stands there at once.
    const behavior =
      drawnRoom.current === room && !prefersReducedMotion() ? ("smooth" as const) : undefined;
    drawnRoom.current = room;
    const centre = () => {
      const open = scroll.querySelector<HTMLElement>("[aria-current=page]");
      if (open === null) return;
      const [view, page] = [scroll.getBoundingClientRect(), open.getBoundingClientRect()];
      const by = page.left - view.left - (view.width - page.width) / 2;
      scroll.scrollBy(behavior === undefined ? { left: by } : { left: by, behavior });
    };
    centre();
    const observer = new ResizeObserver(centre);
    observer.observe(scroll);
    return () => observer.disconnect();
  }, [current, pages.length, room]);
  return (
    <WorkspacePageHeader electron={isElectron}>
      <div
        className="@container/settings-bar flex w-full min-w-0 items-center gap-3"
        data-zerops-surface="settings-bar"
      >
        <span className="flex flex-none" data-settings-rooms="">
          <PlaceSwitch label="Whose settings" name="settings-rooms">
            {ROOMS.map((id) => {
              const to = homes[id];
              if (to === undefined) return null;
              const here = id === room;
              const name = id === "organization" ? organization : "You";
              return (
                <Button
                  aria-current={here ? "true" : undefined}
                  aria-label={name}
                  className="group/place"
                  key={id}
                  render={<Link to={to} />}
                  variant="bare"
                >
                  <PlaceSwitchItem place={id} raised={here}>
                    {id === "organization" ? (
                      <OrganizationMark name={organization} picture={organizationPicture} />
                    ) : person === null ? null : (
                      <PersonAvatar name={person.name} picture={person.picture} size={20} />
                    )}
                    {/* Where the bar is short the marks say it: the room here keeps its name longest. */}
                    <span
                      className={cn(
                        "max-w-40 truncate",
                        here
                          ? "hidden @2xl/settings-bar:inline"
                          : "hidden @5xl/settings-bar:inline",
                      )}
                    >
                      {name}
                    </span>
                  </PlaceSwitchItem>
                </Button>
              );
            })}
          </PlaceSwitch>
        </span>
        {/* On a phone the room's pages scroll sideways under the bar's own edge, the open one in
            view. */}
        <ScrollArea
          className="h-auto w-auto min-w-0"
          data-settings-pages=""
          hideScrollbars
          scrollFade
          scrollFadePadding={false}
          viewportRef={pagesRef}
          viewportTabIndex={-1}
        >
          <div className="w-max p-px pointer-coarse:py-1.25">
            <PlaceSwitch
              label={room === "organization" ? organization : "You"}
              name="settings-pages"
            >
              {pages.map((page) => (
                <Button
                  aria-current={current === page.to ? "page" : undefined}
                  className={cn(
                    "group/place",
                    page.keys === true && current !== page.to && NO_KEYS_HERE,
                  )}
                  key={page.to}
                  onFocus={() => onPoint?.(page.to)}
                  onPointerEnter={() => onPoint?.(page.to)}
                  render={<Link to={page.to} />}
                  variant="bare"
                >
                  <PlaceSwitchItem place={page.to} raised={current === page.to}>
                    {page.label}
                  </PlaceSwitchItem>
                </Button>
              ))}
            </PlaceSwitch>
          </div>
        </ScrollArea>
        {current === null ? null : <SettingsHelp page={current} />}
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
  const pathname = useDrawnPath();
  const person = useMenuPerson();
  const viewOnly = useSettingsViewOnly();
  const place = settingsPlaceOf(pathname);
  const room = place?.room ?? "you";
  const viewer = {
    withOrganization: person?.withOrganization === true,
    administers: person?.administers === true,
    connectsApps: person?.connectsApps === true,
  };
  const pages = settingsRoomPages(room, viewer);
  // The page pointed at, read before it is pressed.
  const [pointed, setPointed] = useState<string | null>(null);
  useSettingsAhead(
    EVERY_PAGE,
    pages.map(({ to }) => to),
    pointed,
  );
  return (
    <BarEndContext value={end}>
      <SettingsBarView
        current={place?.page.to ?? null}
        end={<span className="contents" ref={setEnd} />}
        homes={{
          organization: viewer.withOrganization
            ? settingsRoomPages("organization", viewer)[0]?.to
            : undefined,
          you: settingsRoomPages("you", viewer)[0]?.to,
        }}
        organization={person?.organization ?? "Organization"}
        onPoint={setPointed}
        organizationPicture={person?.organizationPicture ?? null}
        pages={pages}
        person={person}
        room={room}
        viewOnly={viewOnly}
      />
      {/* What fades from page to page under the bar, which stands. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-settings-page="">
        {children}
      </div>
    </BarEndContext>
  );
}
