/**
 * The switch beside the menu's capsule: the organization the app shows, and the list of the
 * person's organizations. Drawn only for a person with two or more.
 */
import type { ZeropsOrganization } from "@t3tools/client-runtime/zerops";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import {
  createContext,
  type KeyboardEvent,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { cn, isMacPlatform } from "~/lib/utils";
import { useOrganizationsOpened } from "~/zerops/organizationsOpened";

import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Kbd } from "../ui/kbd";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Row } from "../ui/row";
import { useSidebar } from "../ui/sidebar";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { OrganizationMark } from "./OrganizationMark";
import {
  organizationAriaKey,
  type OrganizationGroup,
  organizationGroups,
  organizationKey,
  ORGANIZATIONS_SEARCHED_FROM,
} from "./OrganizationSwitch.logic";
import { RailTip } from "./SidebarRailTip";
import {
  useOrganizationInvitations,
  useOrganizations,
  useSwitchOrganization,
} from "./useOrganizationSwitch";

type OrganizationListOpen = readonly [
  openIn: string | null,
  setOpenIn: (openIn: string | null) => void,
];
const OrganizationListContext = createContext<OrganizationListOpen | null>(null);

/** The menu's tree is replaced while it loads, but must keep the list the person opened. */
export function OrganizationListProvider({ children }: { readonly children: ReactNode }) {
  const [openIn, setOpenIn] = useState<string | null>(null);
  const value = useMemo<OrganizationListOpen>(() => [openIn, setOpenIn], [openIn]);
  return <OrganizationListContext value={value}>{children}</OrganizationListContext>;
}

export function OrganizationSwitch({ upright = false }: { readonly upright?: boolean }) {
  const { organizations, current } = useOrganizations();
  const shared = useContext(OrganizationListContext);
  const own = useState<string | null>(null);
  const [openIn, setOpenIn] = shared ?? own;
  const shown = current?.membershipId;
  // Coming back to an organization does not open the list again.
  useEffect(() => {
    if (openIn !== null && shown !== undefined && !openIn.endsWith(` ${shown}`)) setOpenIn(null);
  }, [openIn, setOpenIn, shown]);
  if (current === null || organizations.length < 2) return null;
  // The list closes once another organization is shown, whichever way it was picked. The open menu
  // and the closed one both stand drawn, and only the pressed one opens.
  const here = `${upright ? "rail" : "menu"} ${current.membershipId}`;
  return (
    <Popover onOpenChange={(open) => setOpenIn(open ? here : null)} open={openIn === here}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <Button
                  aria-label={`${current.name}: switch organization`}
                  className="group/switch flex-none"
                  data-zerops-surface="sidebar-organization"
                  shape="round"
                  variant="bare"
                />
              }
            />
          }
        >
          <span
            className={cn(
              "flex items-center gap-1 rounded-full bg-capsule ring-1 ring-capsule-edge transition-colors duration-150 ease-out-strong group-hover/switch:bg-capsule-hover group-data-popup-open/switch:bg-capsule-hover motion-reduce:transition-none",
              upright ? "w-11 flex-col py-1.5" : "h-10 p-1 pe-2 @max-[22rem]/sidebar-header:pe-1",
            )}
          >
            <OrganizationMark name={current.name} picture={current.picture ?? null} size="lg" />
            <ChevronDownIcon
              aria-hidden="true"
              className={cn(
                "size-4 text-sidebar-muted-foreground",
                !upright && "@max-[22rem]/sidebar-header:hidden",
              )}
            />
          </span>
        </TooltipTrigger>
        <TooltipPopup side={upright ? "right" : "bottom"}>
          <RailTip name={current.name} />
        </TooltipPopup>
      </Tooltip>
      <PopoverPopup
        align="start"
        aria-label="Your organizations"
        collisionAvoidance={{ align: "shift" }}
        collisionPadding={16}
        padding="none"
        side={upright ? "right" : "bottom"}
        width="rows"
      >
        <OrganizationList
          current={current}
          onClose={() => setOpenIn(null)}
          organizations={organizations}
        />
      </PopoverPopup>
    </Popover>
  );
}

/** The arrows walk the names. */
function walk(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const names = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-organization-name]")];
  const at = names.indexOf(event.target as HTMLElement);
  const next = names[event.key === "ArrowDown" ? at + 1 : at < 0 ? names.length - 1 : at - 1];
  if (next === undefined) return;
  event.preventDefault();
  next.focus();
}

function OrganizationList({
  current,
  organizations,
  onClose,
}: {
  readonly current: ZeropsOrganization;
  readonly organizations: ReadonlyArray<ZeropsOrganization>;
  readonly onClose: () => void;
}) {
  const invited = useOrganizationInvitations();
  const switchTo = useSwitchOrganization();
  const { isMobile, setOpenMobile } = useSidebar();
  const [words, setWords] = useState("");
  const opened = useOrganizationsOpened();
  const mac = isMacPlatform(navigator.platform);
  const groups = organizationGroups(organizations, opened, words);
  const pick = (membershipId: string) => {
    onClose();
    if (isMobile) setOpenMobile(false);
    switchTo(membershipId);
  };
  const shared = { current, mac, onPick: pick, organizations };
  return (
    <>
      <div
        className="flex max-h-[min(34rem,75dvh)] min-h-0 flex-col"
        onKeyDown={walk}
        role="presentation"
      >
        {organizations.length < ORGANIZATIONS_SEARCHED_FROM ? null : (
          <div className="flex-none p-2 pb-1">
            <Input
              aria-label="Find an organization"
              autoFocus={!isMobile}
              onChange={(event) => setWords(event.currentTarget.value)}
              onKeyDown={(event) => {
                const best = groups[0]?.rows[0];
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                if (words.trim() !== "" && best !== undefined) pick(best.membershipId);
              }}
              placeholder="Find an organization"
              value={words}
            />
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
          <OrganizationRows
            {...shared}
            groups={groups}
            invited={words.trim() === "" ? invited : []}
          />
          {groups.length === 0 ? (
            <Text className="px-3 py-2" role="status" variant="note">
              None of your organizations is called that.
            </Text>
          ) : null}
        </div>
        <div className="flex-none border-t border-border px-4 py-2.5 pointer-coarse:hidden">
          <Text variant="note">{`${mac ? "Control" : "Ctrl, Shift"} and a number to switch`}</Text>
        </div>
      </div>
      {/* Every row, out of sight: it holds the width while a search leaves out the longest name. The
          end padding is the scrollbar's room. */}
      <div aria-hidden="true" className="invisible h-0 overflow-hidden px-1.5" inert>
        <div className="pe-(--app-scrollbar-width)">
          <OrganizationRows
            {...shared}
            groups={organizationGroups(organizations, opened, "")}
            invited={invited}
          />
        </div>
      </div>
    </>
  );
}

function OrganizationRows({
  groups,
  invited,
  organizations,
  current,
  mac,
  onPick,
}: {
  readonly groups: ReadonlyArray<OrganizationGroup<ZeropsOrganization>>;
  readonly invited: ReturnType<typeof useOrganizationInvitations>;
  readonly organizations: ReadonlyArray<ZeropsOrganization>;
  readonly current: ZeropsOrganization;
  readonly mac: boolean;
  readonly onPick: (membershipId: string) => void;
}) {
  return (
    <>
      {groups.map(({ label, rows }) => (
        <div key={label ?? "rows"}>
          {label === null ? null : (
            <Text className="px-3 pt-2 pb-1" variant="label">
              {label}
            </Text>
          )}
          <ul className="m-0 grid list-none gap-0.5 p-0">
            {rows.map((organization) => (
              <OrganizationRow
                here={organization.membershipId === current.membershipId}
                key={organization.membershipId}
                mac={mac}
                onPick={() => onPick(organization.membershipId)}
                organization={organization}
                place={organizations.indexOf(organization)}
              />
            ))}
          </ul>
        </div>
      ))}
      {invited.map(({ id, name }) => (
        <Row
          key={id}
          lead={
            <span className="opacity-50">
              <OrganizationMark name={name} picture={null} />
            </span>
          }
          line="Invited. Accept it from the Zerops email."
          size="sm"
          title={name}
        />
      ))}
    </>
  );
}

function OrganizationRow({
  organization,
  here,
  place,
  mac,
  onPick,
}: {
  readonly organization: ZeropsOrganization;
  readonly here: boolean;
  /** Its place in the membership order, which its key keeps. */
  readonly place: number;
  readonly mac: boolean;
  readonly onPick: () => void;
}) {
  const { name, picture } = organization;
  const key = organizationKey(place, mac);
  return (
    <li>
      <Row
        aria-current={here ? "true" : undefined}
        aria-keyshortcuts={organizationAriaKey(place, mac)}
        data-organization-name=""
        lead={<OrganizationMark name={name} picture={picture ?? null} />}
        meta={
          here ? (
            <CheckIcon aria-label="Shown now" className="size-4 translate-y-0.5" />
          ) : key === null ? null : (
            <span aria-hidden="true" className="pointer-coarse:hidden">
              <Kbd>{key}</Kbd>
            </span>
          )
        }
        onClick={onPick}
        picked={here}
        pressable
        render={<button type="button" />}
        size="sm"
        title={name}
        titleWraps
      />
    </li>
  );
}
