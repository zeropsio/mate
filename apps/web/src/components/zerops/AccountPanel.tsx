/**
 * What the menu's capsule opens into: the pages of the organization the menu shows, the person's
 * own, and the rest of Zerops, side by side, under the capsule itself. Its head says who the person
 * is and where, as Platform's does; the organization there opens the list of the others, a card
 * under it, so the panel never moves.
 */
import type {
  ZeropsOrganization,
  ZeropsOrganizationInvitation,
} from "@t3tools/client-runtime/zerops";
import type { OtherWaits } from "@t3tools/client-runtime/data";
import { Link } from "@tanstack/react-router";
import {
  ChevronsUpDownIcon,
  LogOutIcon,
  MonitorIcon,
  MoonIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PlusIcon,
  SunIcon,
} from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { oneOrMany } from "@t3tools/shared/listWords";

import { cn } from "~/lib/utils";

import type { MenuAccountFacts } from "~/zerops/menuAccount";
import type { OrganizationMutes } from "~/zerops/otherOrganizations";
import { ZEROPS_DOCS_URL } from "~/zerops/zeropsDocs";

import { NO_KEYS_HERE, type SettingsPage, type SettingsPagePath } from "../settings/settingsRooms";
import { SETTINGS_PAGE_ICONS } from "../settings/settingsSectionIcons";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Kbd } from "../ui/kbd";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { BoxMark, ZeropsMark } from "../ZeropsMark";
import { ChiefLeads, type LedMate } from "./chief/ChiefLeads";
import { CHIEF_IS } from "./chief/chiefTop.logic";
import { MateDot } from "./MateDot";
import { OrganizationList } from "./OrganizationList";
import { OrganizationMark } from "./OrganizationMark";
import { neededElsewhereWords } from "./OrganizationSwitch.logic";

type AppearanceMode = "system" | "light" | "dark";

export interface AccountPanelProps {
  /** The capsule it opened from, drawn again in its place. */
  readonly capsule: ReactNode;
  /** The menu is closed, so the capsule stands upright. */
  readonly upright?: boolean | undefined;
  readonly name: string;
  readonly email: string | null;
  readonly organization: ZeropsOrganization | null;
  /** The person's role there: "Owner". */
  readonly organizationRole: string | null;
  readonly organizations: ReadonlyArray<ZeropsOrganization>;
  /** Organizations that invited the person and wait for them to accept: listed, never chosen. */
  readonly invitations: ReadonlyArray<ZeropsOrganizationInvitation>;
  /** With how much waits there, to open its Needs you. */
  readonly onSelectOrganization: (membershipId: string, waiting?: number) => void;
  /** What HQ says of the person's other organizations. */
  readonly waits: OtherWaits;
  readonly mutes: OrganizationMutes;
  /** The organizations are listed. */
  readonly switching: boolean;
  readonly onSwitching: (switching: boolean) => void;
  readonly pages: {
    readonly organization: ReadonlyArray<SettingsPage>;
    readonly you: ReadonlyArray<SettingsPage>;
  };
  /** The page open now. */
  readonly current: SettingsPagePath | null;
  readonly facts: MenuAccountFacts;
  /** The person may invite to the organization. */
  readonly invites: boolean;
  readonly appearance: AppearanceMode;
  readonly onAppearance: (mode: AppearanceMode) => void;
  /** The Chief the person may have and has not: whom it would give work to, and its way there. */
  readonly chiefOffer?:
    | { readonly mates: ReadonlyArray<LedMate>; readonly onSetUp: () => void }
    | undefined;
  readonly signOut: {
    readonly busy: boolean;
    readonly failed: boolean;
    readonly onPress: () => void;
  };
  /** The Zerops apps beside Mate. */
  readonly places: { readonly hq: string; readonly platform: string; readonly box: string };
  /** A press that leads somewhere else was made: what the panel stands over closes with it. */
  readonly onLeave: () => void;
  /** Opens and shuts the menu; none on a phone, where the menu is a sheet. */
  readonly menu: { readonly shortcut: string | undefined; readonly onToggle: () => void } | null;
}

/** Zerops' help, in the words every Zerops app's menu ends in. */
const HELP = [
  ["Documentation", ZEROPS_DOCS_URL],
  ["Discord", "https://discord.com/invite/WDvCZ54"],
  ["Support", "mailto:support@zerops.io"],
] as const;

/**
 * One of the panel's rows, 40 px: its press covers the whole of it, a second press of its own (an
 * invite, a switch) standing above that.
 */
function PanelRow({
  icon,
  label,
  end,
  extra,
  current = false,
  render,
  onClick,
  disabled = false,
}: {
  readonly icon: ReactNode;
  readonly label: string;
  readonly end?: ReactNode;
  readonly extra?: ReactNode;
  readonly current?: boolean;
  /** What the press is where it goes somewhere: a link. */
  readonly render?: ReactElement | undefined;
  readonly onClick?: (() => void) | undefined;
  readonly disabled?: boolean;
}) {
  return (
    <div
      className="relative flex h-10 pointer-coarse:h-11 items-center gap-3 rounded-control px-2.5 transition-colors duration-150 ease-out-strong hover:bg-item-hover data-current:bg-item-picked motion-reduce:transition-none"
      data-current={current ? "" : undefined}
    >
      <span className="grid size-5 flex-none place-items-center text-muted-foreground *:size-4.5">
        {icon}
      </span>
      <Button
        aria-current={current ? "page" : undefined}
        className="grid min-w-0 flex-1 text-start after:absolute after:inset-0"
        disabled={disabled}
        onClick={onClick}
        variant="bare"
        {...(render === undefined ? {} : { render })}
      >
        <Text truncate variant="heading">
          {label}
        </Text>
      </Button>
      {end === undefined || end === null ? null : (
        <span className="flex-none text-body text-muted-foreground tabular-nums">{end}</span>
      )}
      {extra === undefined ? null : <span className="relative z-1 flex-none">{extra}</span>}
    </div>
  );
}

function ColumnHead({ children }: { readonly children: string }) {
  return (
    <div className="flex h-9 items-center px-2.5">
      <Text variant="label">{children}</Text>
    </div>
  );
}

const APPEARANCES = [
  { mode: "system", label: "As your system", Icon: MonitorIcon },
  { mode: "light", label: "Light", Icon: SunIcon },
  { mode: "dark", label: "Dark", Icon: MoonIcon },
] as const;

function AppearanceSwitch({
  mode,
  onMode,
}: {
  readonly mode: AppearanceMode;
  readonly onMode: (mode: AppearanceMode) => void;
}) {
  return (
    <ToggleGroup
      aria-label="Light or dark"
      onValueChange={(next) => {
        const picked = APPEARANCES.find((entry) => entry.mode === next[0]);
        if (picked !== undefined) onMode(picked.mode);
      }}
      value={[mode]}
    >
      {APPEARANCES.map(({ mode: value, label, Icon }) => (
        <Tooltip key={value}>
          <TooltipTrigger render={<Toggle aria-label={label} value={value} />}>
            <Icon className="size-3.5" />
          </TooltipTrigger>
          <TooltipPopup>{label}</TooltipPopup>
        </Tooltip>
      ))}
    </ToggleGroup>
  );
}

const CREDIT_INK = {
  quiet: undefined,
  low: "font-medium text-status-attention-text",
  out: "font-medium text-status-failed-text",
} as const;

/** What stands after a page's name: one fact, only where it says something. */
function pageEnd(to: SettingsPagePath, facts: MenuAccountFacts): ReactNode {
  switch (to) {
    case "/settings/team":
      return facts.people;
    case "/settings/billing":
      return facts.credit === null ? null : (
        <span className={cn(CREDIT_INK[facts.credit.tone], !facts.credit.live && "opacity-60")}>
          {facts.credit.amount} left
          {facts.credit.words === null ? null : (
            <span className="sr-only">, {facts.credit.words}</span>
          )}
        </span>
      );
    case "/settings/notifications":
      return facts.rings ? "On" : "Off";
    case "/settings/providers":
      return facts.signIns === 0 ? null : (
        <span className="text-status-attention-text">
          {oneOrMany(facts.signIns, "1 needs sign-in", `${String(facts.signIns)} need sign-in`)}
        </span>
      );
    default:
      return null;
  }
}

/**
 * Where the person is, at the end of the panel's head: the organization and their role in it. For a
 * person in several it is the press that lists the others, and its dot says that one of those needs
 * them. On a phone it stands under the head, as wide as the panel.
 */
function OrganizationHere({
  organization,
  role,
  organizations,
  invitations,
  waits,
  mutes,
  onPick,
  switching,
  onSwitching,
}: Pick<
  AccountPanelProps,
  "organizations" | "invitations" | "waits" | "mutes" | "switching" | "onSwitching"
> & {
  readonly organization: ZeropsOrganization;
  readonly role: string | null;
  readonly onPick: (membershipId: string, waiting?: number) => void;
}) {
  const { name } = organization;
  const who = (
    <>
      <OrganizationMark name={name} picture={organization.picture} size="md" />
      <Text className="min-w-0 flex-1 text-start sm:max-w-52" truncate variant="description">
        <span className="font-medium text-foreground">{name}</span>
        {role === null ? null : ` · ${role}`}
      </Text>
    </>
  );
  const look = "flex h-10 w-full items-center gap-2.5 rounded-full ps-2";
  if (organizations.length + invitations.length < 2)
    return <span className={cn(look, "pe-3 sm:w-auto")}>{who}</span>;
  const needed = neededElsewhereWords(organizations, waits);
  return (
    <Popover onOpenChange={onSwitching} open={switching}>
      <PopoverTrigger
        render={
          <Button
            aria-label={`${name}: switch organization${needed === null ? "" : `. ${needed}`}`}
            className="group/organization min-w-0 max-sm:w-full"
            data-zerops-surface="account-organization"
            shape="round"
            variant="bare"
          />
        }
      >
        <span
          className={cn(
            look,
            "bg-item-hover pe-2.5 text-muted-foreground transition-colors duration-150 ease-out-strong group-hover/organization:bg-item-picked group-data-popup-open/organization:bg-item-picked motion-reduce:transition-none",
          )}
        >
          {who}
          {needed !== null ? <MateDot place="inline" tone="attention" /> : null}
          <ChevronsUpDownIcon aria-hidden="true" className="size-4 flex-none" />
        </span>
      </PopoverTrigger>
      <PopoverPopup
        align="end"
        aria-label="Your organizations"
        collisionAvoidance={{ align: "shift" }}
        collisionPadding={16}
        padding="none"
        width="rows"
      >
        <OrganizationList
          current={organization.membershipId}
          invitations={invitations}
          mutes={mutes}
          onPick={onPick}
          organizations={organizations}
          waits={waits}
        />
      </PopoverPopup>
    </Popover>
  );
}

/** What the panel leads with until the person has a Chief: what it does, over whom, and its press. */
function ChiefOffer({
  mates,
  onSetUp,
}: {
  readonly mates: ReadonlyArray<LedMate>;
  readonly onSetUp: () => void;
}) {
  return (
    <div className="px-2 pt-1 pb-2">
      <Card size="md" tone="mate" variant="wash">
        {/* Its words stand on the rows' words under it, its picture over the last column's marks. */}
        <div className="flex flex-col items-start gap-x-6 gap-y-4 sm:flex-row sm:items-center sm:ps-5.25 sm:pe-3.25">
          <span className="flex-none sm:order-last">
            <ChiefLeads mates={mates} />
          </span>
          <div className="grid min-w-0 flex-1 justify-items-start gap-1">
            <Text variant="lead">{CHIEF_IS.headline}</Text>
            <Text variant="description">{CHIEF_IS.sentence}</Text>
            <Button className="mt-3" onClick={onSetUp} variant="primary">
              Set up
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

export function AccountPanel({
  capsule,
  upright = false,
  name,
  email,
  organization,
  organizationRole,
  organizations,
  invitations,
  onSelectOrganization,
  waits,
  mutes,
  switching,
  onSwitching,
  pages,
  current,
  facts,
  invites,
  appearance,
  onAppearance,
  chiefOffer,
  signOut,
  places,
  onLeave,
  menu,
}: AccountPanelProps) {
  const page = (entry: SettingsPage, extra?: ReactNode) => {
    const Icon = SETTINGS_PAGE_ICONS[entry.to];
    const row = (
      <PanelRow
        current={current === entry.to}
        end={pageEnd(entry.to, facts)}
        extra={extra}
        icon={<Icon />}
        key={entry.to}
        label={entry.label}
        onClick={onLeave}
        render={<Link to={entry.to} />}
      />
    );
    return entry.keys === true && current !== entry.to ? (
      <div className={NO_KEYS_HERE} key={entry.to}>
        {row}
      </div>
    ) : (
      row
    );
  };
  return (
    <div
      className="flex max-h-[inherit] w-162 max-w-full flex-col"
      data-zerops-surface="account-panel"
    >
      <div
        className={cn(
          "flex flex-none flex-wrap gap-x-3.5 gap-y-2 p-2",
          upright ? "items-end" : "items-start",
        )}
      >
        {capsule}
        <div className="flex h-10 min-w-0 flex-1 flex-col justify-center">
          <Text truncate variant="headline">
            {name}
          </Text>
          {email === null ? null : (
            <Text truncate variant="remark">
              {email}
            </Text>
          )}
        </div>
        {organization === null ? null : (
          <OrganizationHere
            invitations={invitations}
            mutes={mutes}
            onPick={(membershipId, waiting) => {
              onLeave();
              onSelectOrganization(membershipId, waiting);
            }}
            onSwitching={onSwitching}
            organization={organization}
            organizations={organizations}
            role={organizationRole}
            switching={switching}
            waits={waits}
          />
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {chiefOffer === undefined ? null : (
          <ChiefOffer mates={chiefOffer.mates} onSetUp={chiefOffer.onSetUp} />
        )}
        <div className="grid grid-cols-1 gap-x-2 gap-y-3 px-2 pt-2 pb-3 sm:grid-cols-[212px_minmax(0,1fr)_136px]">
          <div>
            <ColumnHead>Organization</ColumnHead>
            {pages.organization.map((entry) =>
              page(
                entry,
                entry.to === "/settings/team" && invites ? (
                  <Button
                    onClick={onLeave}
                    render={<Link to="/settings/team/invite" />}
                    size="xs"
                    variant="secondary"
                  >
                    <PlusIcon />
                    Invite
                  </Button>
                ) : undefined,
              ),
            )}
          </div>
          <div>
            <ColumnHead>You</ColumnHead>
            {pages.you.map((entry) =>
              page(
                entry,
                entry.to === "/settings/appearance" ? (
                  <AppearanceSwitch mode={appearance} onMode={onAppearance} />
                ) : undefined,
              ),
            )}
            {/* The panel stays while it signs out, so a failure shows where it was pressed. */}
            <PanelRow
              disabled={signOut.busy}
              end={signOut.busy ? <Spinner size="xs" tone="muted" /> : undefined}
              icon={<LogOutIcon />}
              label={signOut.failed ? "Sign out failed. Try again" : "Sign out"}
              onClick={signOut.onPress}
            />
          </div>
          <div>
            <ColumnHead>Zerops</ColumnHead>
            {(
              [
                ["HQ", places.hq, <ZeropsMark key="hq" variant="company" />],
                ["Platform", places.platform, <ZeropsMark key="platform" />],
                ["Box", places.box, <BoxMark key="box" />],
              ] as const
            ).map(([label, href, mark]) => (
              <PanelRow
                icon={mark}
                key={label}
                label={label}
                onClick={onLeave}
                render={<a href={href} rel="noreferrer" target="_blank" />}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="flex flex-none flex-wrap items-center gap-1 border-t border-border px-2 py-2">
        {HELP.map(([words, href]) => (
          <Button
            key={words}
            render={<a href={href} rel="noreferrer" target="_blank" />}
            size="sm"
            variant="ghost-muted"
          >
            {words}
          </Button>
        ))}
        {menu === null ? null : (
          <span className="ms-auto flex">
            <Button onClick={menu.onToggle} size="sm" variant="ghost-muted">
              {upright ? <PanelLeftOpenIcon /> : <PanelLeftCloseIcon />}
              {upright ? "Open the menu" : "Close the menu"}
              {menu.shortcut === undefined ? null : <Kbd size="sm">{menu.shortcut}</Kbd>}
            </Button>
          </span>
        )}
      </div>
    </div>
  );
}
