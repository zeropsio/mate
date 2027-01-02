"use client";

import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import * as React from "react";
import { createPortal } from "react-dom";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { buttonVariants } from "./button";
import { FOOT_PLACE, FOOT_SCRIM, FOOT_SURFACE, FootBar, escapeFrom } from "./sheet";
import { gatedPortal } from "./portal-gate";

const Menu = MenuPrimitive.Root;

const MenuPortal = gatedPortal(MenuPrimitive.Portal);

function MenuTrigger({ className, children, ...props }: MenuPrimitive.Trigger.Props) {
  return (
    <MenuPrimitive.Trigger className={className} data-slot="menu-trigger" {...props}>
      {children}
    </MenuPrimitive.Trigger>
  );
}

/**
 * How wide a menu stands, never past the viewport:
 * - `auto` (the default): as wide as its words, from 10rem: a short list of verbs;
 * - `fit`: as wide as its words, from 14rem to 25rem, wrapping past it: a menu whose lines run
 *   long or vary (a reason under a verb, an address, a version, a heading over the verbs);
 * - `sm` 14rem, `md` 18rem, `lg` 364 px: one width whatever it holds, a long name cut at its edge:
 *   `sm` a list of names (Mates, projects, what ends soon), `md` rows with a second word or line
 *   (chats, sites, an account and its organizations), `lg` rows that say what they do in a line
 *   each (the crew's verbs, as wide as a Crew tab);
 * - `anchor`: the width of the press that opens it (a picker heading a column).
 */
type MenuWidth = "auto" | "fit" | "sm" | "md" | "lg" | "anchor";

const MENU_WIDTH: Record<MenuWidth, string> = {
  auto: "min-w-[min(10rem,calc(100vw-2rem))]",
  fit: "min-w-[min(14rem,calc(100vw-2rem))] max-w-[min(25rem,calc(100vw-2rem))]",
  sm: "w-56",
  md: "w-72",
  lg: "w-91",
  anchor: "w-(--anchor-width)",
};

/** How a menu that drops down or up keeps clear of the edge (`MenuPopup`). */
const DROP_DOWN_AVOIDANCE: Partial<
  Record<
    NonNullable<MenuPrimitive.Positioner.Props["side"]>,
    MenuPrimitive.Positioner.Props["collisionAvoidance"]
  >
> = {
  bottom: { side: "flip", align: "shift", fallbackAxisSide: "none" },
  top: { side: "flip", align: "shift", fallbackAxisSide: "none" },
};

function MenuPopup({
  children,
  className,
  width = "auto",
  sideOffset = 4,
  align = "center",
  alignOffset,
  side = "bottom",
  anchor,
  keepMounted = false,
  scrim = true,
  ...props
}: MenuPrimitive.Popup.Props & {
  align?: MenuPrimitive.Positioner.Props["align"];
  sideOffset?: MenuPrimitive.Positioner.Props["sideOffset"];
  alignOffset?: MenuPrimitive.Positioner.Props["alignOffset"];
  side?: MenuPrimitive.Positioner.Props["side"];
  anchor?: MenuPrimitive.Positioner.Props["anchor"];
  keepMounted?: boolean;
  /** At a phone's foot, whether it dims the page: a menu a row opened stands over its parent's scrim. */
  scrim?: boolean;
  width?: MenuWidth;
}) {
  return (
    <MenuPortal keepMounted={keepMounted}>
      {scrim ? <MenuPrimitive.Backdrop className={FOOT_SCRIM} data-slot="menu-backdrop" /> : null}
      <MenuPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        // A menu under or over its press stays there: short of room on both, it scrolls in what
        // room it has and is nudged along, never thrown beside its press over the next surface.
        collisionAvoidance={DROP_DOWN_AVOIDANCE[side] ?? undefined}
        className={cn(
          "z-[130] data-anchor-hidden:pointer-events-none data-anchor-hidden:opacity-0",
          FOOT_PLACE,
        )}
        data-slot="menu-positioner"
        side={side}
        sideOffset={sideOffset}
      >
        <MenuPrimitive.Popup
          className={cn(
            "popup-surface relative flex origin-(--transform-origin) rounded-card shadow-popup outline-none focus:outline-none",
            // Portaled menus can overlap an Electron window drag region (e.g.
            // the Review panel header). Drag hit-testing ignores z-index, so
            // the topmost row would stay unhoverable without this opt-out.
            "[-webkit-app-region:no-drag]",
            "max-w-[calc(100vw-2rem)]",
            MENU_WIDTH[width],
            FOOT_SURFACE,
            className,
          )}
          data-slot="menu-popup"
          {...props}
        >
          <FootBar silent />
          <div className="max-h-(--available-height) w-full overflow-y-auto p-1 max-sm:pointer-coarse:px-2">
            {children}
          </div>
        </MenuPrimitive.Popup>
      </MenuPrimitive.Positioner>
    </MenuPortal>
  );
}

/** A point of the window, as a pointer's event gives it. */
export interface MenuPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * A menu a right press opens, with no press of its own: at the pointer on something large (a row),
 * under what was pressed where no point is given, so a small name stays read. `within` is what was
 * pressed: the menu's unseen trigger stands in it, so it reads as the one whose menu is open
 * (`data-popup-open`). The page under it stays live: a press elsewhere closes it, and a right press
 * elsewhere opens that one's.
 */
function RightPressMenu({
  at,
  within,
  label,
  onClose,
  finalFocus,
  children,
}: {
  at?: MenuPoint | undefined;
  within: HTMLElement;
  /** What the menu is of, as a screen reader hears it. */
  label: string;
  onClose: () => void;
  finalFocus: () => HTMLElement | null;
  children: React.ReactNode;
}) {
  const anchor = React.useMemo(
    () =>
      at === undefined
        ? within
        : { getBoundingClientRect: () => DOMRect.fromRect({ x: at.x, y: at.y }) },
    [at, within],
  );
  return (
    <Menu
      modal={false}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
    >
      {createPortal(
        <MenuTrigger
          nativeButton={false}
          render={
            <span
              aria-hidden
              className="pointer-events-none absolute size-0 overflow-hidden"
              tabIndex={-1}
            />
          }
        />,
        within,
      )}
      <MenuPopup
        align="start"
        anchor={anchor}
        aria-label={label}
        finalFocus={finalFocus}
        // A right press on the menu itself is no press on the page beneath it.
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        sideOffset={at === undefined ? 8 : 2}
        width="fit"
      >
        {children}
      </MenuPopup>
    </Menu>
  );
}

function MenuGroup(props: MenuPrimitive.Group.Props) {
  return <MenuPrimitive.Group data-slot="menu-group" {...props} />;
}

/**
 * One row of a menu. The item under the cursor, the pointer's or the arrow keys' (one at a time),
 * lights on the item's hover ground (`bg-item-hover`), as a pressable row does anywhere: it is
 * where the cursor is, not a pick, so it never takes the picked ground. A sub-menu's trigger keeps
 * that ground while its sub-menu is open. `destructive` keeps its red under the cursor. `roomy`
 * rows stand 32 px tall, their mark further from the name, in a menu of places to go.
 */
function MenuItem({
  className,
  inset,
  density = "default",
  variant = "default",
  ...props
}: MenuPrimitive.Item.Props & {
  inset?: boolean;
  density?: "default" | "roomy" | "touch";
  variant?: "default" | "destructive" | "ghost";
}) {
  return (
    <MenuPrimitive.Item
      className={cn(
        "[&>svg]:-mx-0.5 flex min-h-8 cursor-pointer select-none items-center gap-2 rounded-control px-2 py-1 text-body text-foreground outline-none data-disabled:pointer-events-none data-disabled:cursor-not-allowed aria-disabled:cursor-not-allowed highlighted:bg-item-hover data-inset:ps-8 data-[variant=destructive]:text-destructive-foreground data-disabled:opacity-64 aria-disabled:opacity-64 sm:min-h-7 pointer-coarse:min-h-11 sm:pointer-coarse:min-h-11 [&>svg:not([class*='opacity-'])]:opacity-80 [&>svg:not([class*='size-'])]:size-4.5 sm:[&>svg:not([class*='size-'])]:size-4 [&>svg:not([class*='text-'])]:text-muted-foreground data-[variant=destructive]:[&>svg:not([class*='text-'])]:text-current [&>svg]:pointer-events-none [&>svg]:shrink-0",
        variant === "ghost" &&
          buttonVariants({
            variant: "ghost",
            size: "sm",
            className: "h-auto min-h-7 w-full sm:text-caption",
          }),
        density === "roomy" && "min-h-8 gap-3 sm:min-h-8",
        density === "touch" && "min-h-10 sm:min-h-10",
        className,
      )}
      data-density={density}
      data-inset={inset}
      data-slot="menu-item"
      data-variant={variant}
      {...props}
    />
  );
}

/**
 * A second press at a row's end, over its item: a link in the menu's own arrow-key order, a square
 * as tall as the row less its inset, always shown, lit under the cursor on its own while the row's
 * item goes dark; pressed, it shuts the menu as its page opens. Its parent is the row (`relative`),
 * the item before it.
 */
function MenuEndLink({ className, closeOnClick = true, ...props }: MenuPrimitive.LinkItem.Props) {
  return (
    <MenuPrimitive.LinkItem
      closeOnClick={closeOnClick}
      className={cn(
        "absolute inset-y-1 end-1 flex aspect-square cursor-pointer items-center justify-center rounded-control text-muted-foreground outline-none highlighted:bg-item-hover highlighted:text-foreground [&>svg]:pointer-events-none [&>svg]:size-4 [&>svg]:shrink-0",
        className,
      )}
      data-slot="menu-end-link"
      {...props}
    />
  );
}

// Trim font leading so visible letters center with the icons in touch rows.
// Symmetric padding keeps accents and descenders inside truncated labels.
function MenuItemLabel({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="menu-item-label"
      className={cn(
        "min-w-0 truncate in-data-[density=touch]:[text-box:trim-both_cap_alphabetic] supports-[text-box:trim-both_cap_alphabetic]:in-data-[density=touch]:py-[0.5em]",
        className,
      )}
      {...props}
    />
  );
}

/**
 * An item's label with its description as a second line: why the item stands off, or what it
 * does. The description is the item's accessible description (`descriptionId`, passed to the
 * item's `aria-describedby`), so it is heard as well as seen — a disabled item takes no pointer.
 */
function MenuItemText({
  label,
  description,
  descriptionId,
}: {
  label: React.ReactNode;
  description: React.ReactNode;
  descriptionId: string;
}) {
  return (
    <span className="flex min-w-0 flex-col py-0.5" data-slot="menu-item-text">
      <span className="min-w-0 truncate">{label}</span>
      <span
        className="text-muted-foreground text-caption leading-4"
        data-slot="menu-item-description"
        id={descriptionId}
      >
        {description}
      </span>
    </span>
  );
}

function MenuCheckboxItem({
  className,
  children,
  checked,
  variant = "default",
  ...props
}: MenuPrimitive.CheckboxItem.Props & {
  variant?: "default" | "switch";
}) {
  return (
    <MenuPrimitive.CheckboxItem
      checked={checked}
      className={cn(
        "grid min-h-8 in-data-[side=none]:min-w-[calc(var(--anchor-width)+1.25rem)] cursor-pointer items-center gap-2 rounded-control py-1 ps-2 text-body text-foreground outline-none data-disabled:pointer-events-none data-disabled:cursor-not-allowed highlighted:bg-item-hover data-disabled:opacity-64 sm:min-h-7 pointer-coarse:min-h-11 sm:pointer-coarse:min-h-11 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        variant === "switch"
          ? "grid-cols-[1fr_auto] gap-4 pe-1.5"
          : "grid-cols-[1rem_minmax(0,1fr)] pe-4",
        className,
      )}
      data-slot="menu-checkbox-item"
      {...props}
    >
      {variant === "switch" ? (
        <>
          <span className="col-start-1">{children}</span>
          <MenuPrimitive.CheckboxItemIndicator
            className="inset-shadow-[0_1px_--theme(--color-black/4%)] inline-flex h-[calc(var(--thumb-size)+2px)] w-[calc(var(--thumb-size)*2-2px)] shrink-0 items-center rounded-full p-px outline-none transition-[background-color,box-shadow] duration-200 [--thumb-size:--spacing(4)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background data-checked:bg-primary data-unchecked:bg-input data-disabled:opacity-64 sm:[--thumb-size:--spacing(3)]"
            keepMounted
          >
            <span className="pointer-events-none block aspect-square h-full in-[[data-slot=menu-checkbox-item][data-checked]]:origin-[var(--thumb-size)_50%] origin-left in-[[data-slot=menu-checkbox-item][data-checked]]:translate-x-[calc(var(--thumb-size)-4px)] in-[[data-slot=menu-checkbox-item]:active]:not-data-disabled:scale-x-110 in-[[data-slot=menu-checkbox-item]:active]:rounded-[var(--thumb-size)/calc(var(--thumb-size)*1.10)] rounded-(--thumb-size) bg-background shadow-sm/5 will-change-transform [transition:translate_150ms_var(--ease-out-strong),border-radius_150ms_var(--ease-out-strong),scale_150ms_var(--ease-out-strong)_100ms,transform-origin_150ms_var(--ease-out-strong)]" />
          </MenuPrimitive.CheckboxItemIndicator>
        </>
      ) : (
        <>
          <MenuPrimitive.CheckboxItemIndicator className="col-start-1">
            <svg
              fill="none"
              height="24"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              viewBox="0 0 24 24"
              width="24"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path d="M5.252 12.7 10.2 18.63 18.748 5.37" />
            </svg>
          </MenuPrimitive.CheckboxItemIndicator>
          <span className="col-start-2">{children}</span>
        </>
      )}
    </MenuPrimitive.CheckboxItem>
  );
}

function MenuRadioGroup(props: MenuPrimitive.RadioGroup.Props) {
  return <MenuPrimitive.RadioGroup data-slot="menu-radio-group" {...props} />;
}

/**
 * How a radio item says it is the chosen one:
 * - `fill`: it stands on the picked ground (`bg-item-picked`), and stays on it under the cursor;
 * - `check`: a check in front of it, as a checkbox item does — a tint alone
 *   reads as the pointer resting there;
 * - `segment`: one choice on a `MenuSwitch`'s track, the chosen one raised.
 */
type MenuRadioItemVariant = "fill" | "check" | "segment";

const RADIO_ITEM_VARIANT: Record<MenuRadioItemVariant, string> = {
  fill: "[&_svg]:-mx-0.5 flex min-h-8 in-data-[side=none]:min-w-[calc(var(--anchor-width)+1.25rem)] items-center rounded-control px-2 py-1 text-body text-foreground data-checked:bg-item-picked highlighted:not-data-checked:bg-item-hover sm:min-h-7 pointer-coarse:min-h-11 sm:pointer-coarse:min-h-11 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4",
  check:
    "grid min-h-8 in-data-[side=none]:min-w-[calc(var(--anchor-width)+1.25rem)] grid-cols-[1rem_minmax(0,1fr)] items-center gap-2 rounded-control py-1 ps-2 pe-4 text-body text-foreground highlighted:bg-item-hover sm:min-h-7 pointer-coarse:min-h-11 sm:pointer-coarse:min-h-11 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4",
  segment:
    // Three share one row of the track, more stand two to a row (`MenuSwitch`): four choices keep
    // their words whole within the menu's width, "Creation date" never cut.
    "flex min-h-6 items-center justify-center whitespace-nowrap rounded-control px-2 font-medium text-muted-foreground text-caption pointer-coarse:min-h-10 data-checked:bg-popover data-checked:text-foreground data-checked:shadow-xs data-checked:ring-1 data-checked:ring-border highlighted:text-foreground",
};

function MenuRadioItem({
  className,
  children,
  variant = "fill",
  ...props
}: MenuPrimitive.RadioItem.Props & {
  variant?: MenuRadioItemVariant;
}) {
  return (
    <MenuPrimitive.RadioItem
      className={cn(
        "cursor-pointer outline-none data-disabled:pointer-events-none data-disabled:cursor-not-allowed data-disabled:opacity-64 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        RADIO_ITEM_VARIANT[variant],
        className,
      )}
      data-slot="menu-radio-item"
      data-variant={variant}
      {...props}
    >
      {variant === "check" ? (
        <>
          <MenuPrimitive.RadioItemIndicator className="col-start-1">
            <svg
              fill="none"
              height="24"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              viewBox="0 0 24 24"
              width="24"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path d="M5.252 12.7 10.2 18.63 18.748 5.37" />
            </svg>
          </MenuPrimitive.RadioItemIndicator>
          <span className="col-start-2 min-w-0 truncate">{children}</span>
        </>
      ) : (
        <span className={variant === "segment" ? undefined : "min-w-0 flex-1"}>{children}</span>
      )}
    </MenuPrimitive.RadioItem>
  );
}

/**
 * A radio group laid out as a switch: its label, then its choices on one
 * track, three on one row or more two to a row, the chosen one raised — for a setting a person sets
 * once and leaves, where a list of rows would take a row a choice. The
 * columns line up from one switch to the next. Its items are
 * `MenuRadioItem`s with `variant="segment"`, still menu items to the keys and
 * to a screen reader.
 */
function MenuSwitch({
  label,
  children,
  ...props
}: MenuPrimitive.RadioGroup.Props & {
  readonly label: React.ReactNode;
}) {
  return (
    <MenuPrimitive.RadioGroup
      className="flex items-center gap-2 px-2 py-1 pointer-coarse:flex-col pointer-coarse:items-stretch pointer-coarse:gap-1.5"
      data-slot="menu-switch"
      {...props}
    >
      <MenuPrimitive.GroupLabel className="w-11 shrink-0 text-muted-foreground text-caption">
        {label}
      </MenuPrimitive.GroupLabel>
      <div className="grid min-w-0 flex-1 grid-cols-2 gap-0.5 rounded-control bg-foreground/6 p-0.5 has-[>:nth-child(3):last-child]:grid-cols-3">
        {children}
      </div>
    </MenuPrimitive.RadioGroup>
  );
}

function MenuGroupLabel({
  className,
  inset,
  ...props
}: MenuPrimitive.GroupLabel.Props & {
  inset?: boolean;
}) {
  return (
    <MenuPrimitive.GroupLabel
      className={cn(
        "px-2 py-1.5 font-medium text-muted-foreground text-caption data-inset:ps-9 sm:data-inset:ps-8",
        className,
      )}
      data-inset={inset}
      data-slot="menu-label"
      {...props}
    />
  );
}

function MenuSeparator({ className, ...props }: MenuPrimitive.Separator.Props) {
  return (
    <MenuPrimitive.Separator
      className={cn("mx-2 my-1 h-px bg-border", className)}
      data-slot="menu-separator"
      {...props}
    />
  );
}

function MenuShortcut({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      className={cn(
        // A key's hint means nothing under a finger.
        "ms-auto font-medium font-sans text-secondary-label text-caption tracking-widest pointer-coarse:hidden",
        className,
      )}
      data-slot="menu-shortcut"
      {...props}
    />
  );
}

function MenuSub(props: MenuPrimitive.SubmenuRoot.Props) {
  return <MenuPrimitive.SubmenuRoot data-slot="menu-sub" {...props} />;
}

function MenuSubTrigger({
  className,
  inset,
  density = "default",
  children,
  ...props
}: MenuPrimitive.SubmenuTrigger.Props & {
  inset?: boolean;
  /** As `MenuItem`'s: `roomy` among the roomy rows of a menu of places to go. */
  density?: "default" | "roomy" | "touch";
}) {
  return (
    <MenuPrimitive.SubmenuTrigger
      className={cn(
        // Leading-icon treatment matches `MenuItem`: a sub-trigger sits in the
        // same column as the items around it, so its icon has to align and dim
        // with theirs. Scoped away from the last child because the chevron is
        // also a direct svg — on a sub-trigger with no leading icon it is the
        // only one, and these rules would take away its `ms-auto` alignment.
        "[&>svg:not(:last-child)]:-mx-0.5 flex min-h-8 cursor-pointer items-center gap-2 rounded-control px-2 py-1 text-body text-foreground outline-none data-disabled:cursor-not-allowed data-disabled:pointer-events-none highlighted:bg-item-hover data-popup-open:bg-item-hover data-inset:ps-8 data-disabled:opacity-64 sm:min-h-7 pointer-coarse:min-h-11 sm:pointer-coarse:min-h-11 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground [&>svg:not(:last-child):not([class*='opacity-'])]:opacity-80 [&_svg]:pointer-events-none [&>svg]:shrink-0",
        density === "roomy" && "min-h-8 gap-3 sm:min-h-8",
        density === "touch" && "min-h-10 sm:min-h-10",
        className,
      )}
      data-density={density}
      data-inset={inset}
      data-slot="menu-sub-trigger"
      {...props}
    >
      {children}
      <ChevronRightIcon className="-me-0.5 ms-auto opacity-80" />
    </MenuPrimitive.SubmenuTrigger>
  );
}

/** What a row of the menu opened: beside that row; at a phone's foot in the menu's place, the way back first. */
function MenuSubPopup({
  children,
  className,
  sideOffset = 0,
  alignOffset,
  align = "start",
  ...props
}: MenuPrimitive.Popup.Props & {
  align?: MenuPrimitive.Positioner.Props["align"];
  sideOffset?: MenuPrimitive.Positioner.Props["sideOffset"];
  alignOffset?: MenuPrimitive.Positioner.Props["alignOffset"];
  /** Drawn from the moment its menu stands, so what it lists is read before it opens. */
  keepMounted?: boolean;
  width?: MenuWidth;
}) {
  const atFoot = useMediaQuery({ max: "sm", pointer: "coarse" });
  const defaultAlignOffset = align !== "center" ? -5 : undefined;

  return (
    <MenuPopup
      align={align}
      alignOffset={alignOffset ?? defaultAlignOffset}
      className={className}
      data-slot="menu-sub-content"
      scrim={false}
      side="inline-end"
      sideOffset={sideOffset}
      {...props}
    >
      {atFoot ? (
        <MenuItem closeOnClick={false} onClick={(event) => escapeFrom(event.currentTarget)}>
          <ChevronLeftIcon />
          Back
        </MenuItem>
      ) : null}
      {children}
    </MenuPopup>
  );
}

export {
  Menu,
  Menu as DropdownMenu,
  MenuTrigger,
  MenuTrigger as DropdownMenuTrigger,
  MenuPopup,
  MenuPopup as DropdownMenuContent,
  RightPressMenu,
  MenuGroup,
  MenuGroup as DropdownMenuGroup,
  MenuItem,
  MenuEndLink,
  MenuItemLabel,
  MenuItemText,
  MenuCheckboxItem,
  MenuRadioGroup,
  MenuRadioGroup as DropdownMenuRadioGroup,
  MenuRadioItem,
  MenuRadioItem as DropdownMenuRadioItem,
  MenuSwitch,
  MenuGroupLabel,
  MenuGroupLabel as DropdownMenuLabel,
  MenuSeparator,
  MenuShortcut,
  MenuSub,
  MenuSubTrigger,
  MenuSubPopup,
};
