"use client";
import { mergeProps } from "@base-ui/react/merge-props";
import { Select as SelectPrimitive } from "@base-ui/react/select";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import type * as React from "react";

import { buttonVariants } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { FOOT_PLACE, FOOT_SCRIM, FOOT_SURFACE, FootBar } from "~/components/ui/sheet";
import { gatedPortal } from "~/components/ui/portal-gate";

const SelectPortal = gatedPortal(SelectPrimitive.Portal);

const Select = SelectPrimitive.Root;

// `sm:text-body` stays beside the base `text-body`: a size variant's own unprefixed size (compact's
// `text-caption`) then replaces only the phone's, and desktop keeps 14 px.
const selectTriggerVariants = cva(
  "relative inline-flex cursor-pointer select-none items-center justify-between gap-2 border rounded-control text-left text-body sm:text-body outline-none transition-[color,box-shadow,background-color] data-disabled:pointer-events-none data-disabled:opacity-64 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      variant: {
        default:
          "w-full min-w-36 border-input bg-field bg-clip-ground text-foreground shadow-xs/5 ring-ring/24 before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-control)-1px)] not-data-disabled:not-focus-visible:not-aria-invalid:not-data-pressed:before:shadow-edge pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 focus-visible:border-ring focus-visible:ring-[3px] aria-invalid:border-destructive/36 focus-visible:aria-invalid:border-destructive/64 focus-visible:aria-invalid:ring-field-invalid [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='text-'])]:text-icon-muted [[data-disabled],:focus-visible,[aria-invalid],[data-pressed]]:shadow-none",
        /** A quiet trigger: lit on the item's hover ground under the pointer and while open. */
        ghost:
          "tap-room border-transparent text-secondary-label focus-visible:ring-2 focus-visible:ring-ring [:hover,[data-pressed]]:bg-item-hover [:hover,[data-pressed]]:text-foreground",
        /**
         * A choice in a dense property panel, beside `ScrubField`: the segmented track's ground, no
         * edge until the pointer or the focus is on it.
         */
        flat: "w-full min-w-0 border-transparent bg-dense-field text-foreground hover:border-border focus-visible:border-ring data-popup-open:border-ring [&_svg:not([class*='opacity-'])]:opacity-60",
        /** The same choice inside a `FieldBar`: the bar's ground and the bar's edge, none of its own. */
        bare: "w-full min-w-0 border-transparent text-foreground [&_svg:not([class*='opacity-'])]:opacity-60",
      },
      size: {
        compact:
          "h-7 gap-1 rounded-control px-[calc(--spacing(2)-1px)] text-caption [&_svg:not([class*='size-'])]:size-3.5",
        default: "min-h-9 px-[calc(--spacing(3)-1px)] sm:min-h-8 pointer-coarse:min-h-11",
        lg: "min-h-10 px-[calc(--spacing(3)-1px)] sm:min-h-9 pointer-coarse:min-h-12",
        sm: "min-h-8 gap-1.5 px-[calc(--spacing(2.5)-1px)] sm:min-h-7 pointer-coarse:min-h-9",
        xs: "h-7 gap-1 rounded-control px-[calc(--spacing(2)-1px)] text-body sm:h-6 sm:text-caption [&_svg:not([class*='size-'])]:size-4 sm:[&_svg:not([class*='size-'])]:size-3.5",
        /** `ScrubField`'s height and type: 28 px at every width (44 under a finger), caption words. */
        field:
          "h-7 pointer-coarse:h-11 gap-1 rounded-control px-[calc(--spacing(2)-1px)] text-caption sm:text-caption [&_svg:not([class*='size-'])]:size-3.5",
      },
    },
  },
);

/**
 * A field by default. `button` is a secondary Button that opens the list, for a choice offered as
 * a press (*Add persona*); its children carry their own icons. `icon={null}` drops the trailing one.
 */
function SelectTrigger({
  className,
  size = "default",
  variant = "default",
  children,
  icon,
  ...props
}: SelectPrimitive.Trigger.Props &
  Omit<VariantProps<typeof selectTriggerVariants>, "variant"> & {
    variant?: VariantProps<typeof selectTriggerVariants>["variant"] | "button";
    icon?: React.ReactNode;
  }) {
  return (
    <SelectPrimitive.Trigger
      className={cn(
        variant === "button"
          ? buttonVariants({ size: "md", variant: "secondary" })
          : selectTriggerVariants({ size, variant }),
        className,
      )}
      data-slot="select-trigger"
      {...props}
    >
      {children}
      {icon === null ? null : (
        <SelectPrimitive.Icon data-slot="select-icon">
          {icon ?? <ChevronDownIcon className="-me-1 size-3 opacity-50" />}
        </SelectPrimitive.Icon>
      )}
    </SelectPrimitive.Trigger>
  );
}

/**
 * The select-field look for a picker that is not a Select, such as a Menu or
 * Combobox trigger. Render it as that trigger: `<MenuTrigger render={<SelectButton />}>`.
 * `variant="flat"` is the dense property panel's (a variable picked for a value, beside
 * `ScrubField`); `icon={null}` drops the chevron where the row has no room for one.
 */
function SelectButton({
  className,
  size = "default",
  variant = "default",
  icon,
  children,
  render,
  ...props
}: useRender.ComponentProps<"button"> &
  Pick<VariantProps<typeof selectTriggerVariants>, "size"> & {
    readonly variant?: "default" | "flat";
    readonly icon?: null;
  }) {
  const defaultProps = {
    className: cn(selectTriggerVariants({ size, variant }), className),
    "data-slot": "select-trigger",
    type: render ? undefined : ("button" as const),
  };
  return useRender({
    defaultTagName: "button",
    props: {
      ...mergeProps<"button">(defaultProps, props),
      children: (
        <>
          <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-left">
            {children}
          </span>
          {icon === null ? null : (
            <ChevronDownIcon aria-hidden className="-me-1 size-3 shrink-0 opacity-50" />
          )}
        </>
      ),
    },
    render,
  });
}

function SelectValue({ className, ...props }: SelectPrimitive.Value.Props) {
  return (
    <SelectPrimitive.Value
      className={cn("flex-1 truncate data-placeholder:text-placeholder", className)}
      data-slot="select-value"
      {...props}
    />
  );
}

function SelectPopup({
  className,
  children,
  side = "bottom",
  sideOffset = 4,
  align = "start",
  alignOffset = 0,
  alignItemWithTrigger = true,
  matchTriggerWidth = true,
  anchor,
  ...props
}: SelectPrimitive.Popup.Props & {
  side?: SelectPrimitive.Positioner.Props["side"];
  sideOffset?: SelectPrimitive.Positioner.Props["sideOffset"];
  align?: SelectPrimitive.Positioner.Props["align"];
  alignOffset?: SelectPrimitive.Positioner.Props["alignOffset"];
  alignItemWithTrigger?: SelectPrimitive.Positioner.Props["alignItemWithTrigger"];
  matchTriggerWidth?: boolean;
  anchor?: SelectPrimitive.Positioner.Props["anchor"];
}) {
  return (
    <SelectPortal>
      <SelectPrimitive.Backdrop className={FOOT_SCRIM} data-slot="select-backdrop" />
      <SelectPrimitive.Positioner
        align={align}
        alignItemWithTrigger={alignItemWithTrigger}
        alignOffset={alignOffset}
        anchor={anchor}
        className={cn("z-[130] select-none", FOOT_PLACE)}
        data-slot="select-positioner"
        side={side}
        sideOffset={sideOffset}
      >
        <SelectPrimitive.Popup
          className={cn(
            "origin-(--transform-origin) rounded-card text-foreground outline-none",
            FOOT_SURFACE,
          )}
          data-slot="select-popup"
          {...props}
        >
          <FootBar silent />
          <SelectPrimitive.ScrollUpArrow
            className="top-0 z-50 flex h-6 w-full cursor-default items-center justify-center before:pointer-events-none before:absolute before:inset-x-px before:top-px before:h-[200%] before:rounded-t-[calc(var(--radius-card)-1px)] before:bg-linear-to-b before:from-50% before:from-popover"
            data-slot="select-scroll-up-arrow"
          >
            <ChevronUpIcon className="relative size-4.5 sm:size-4" />
          </SelectPrimitive.ScrollUpArrow>
          <div
            className={cn(
              "popup-surface relative h-full rounded-card shadow-popup foot-frame",
              matchTriggerWidth && "min-w-(--anchor-width)",
            )}
          >
            <SelectPrimitive.List
              className={cn(
                "max-h-(--available-height) overflow-y-auto p-1 max-sm:pointer-coarse:px-2",
                className,
              )}
              data-slot="select-list"
            >
              {children}
            </SelectPrimitive.List>
          </div>
          <SelectPrimitive.ScrollDownArrow
            className="bottom-0 z-50 flex h-6 w-full cursor-default items-center justify-center before:pointer-events-none before:absolute before:inset-x-px before:bottom-px before:h-[200%] before:rounded-b-[calc(var(--radius-card)-1px)] before:bg-linear-to-t before:from-50% before:from-popover"
            data-slot="select-scroll-down-arrow"
          >
            <ChevronDownIcon className="relative size-4.5 sm:size-4" />
          </SelectPrimitive.ScrollDownArrow>
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPortal>
  );
}

/**
 * One choice. The one under the cursor, the pointer's or the arrow keys', lights on the item's
 * hover ground (`bg-item-hover`); the chosen one stands on the picked ground (`bg-item-picked`)
 * and stays on it under the cursor: the item draws no check, so its ground is its mark. A disabled
 * one fades, unless its own line says why (`explained`): that one is muted and stays readable.
 */
function SelectItem({
  className,
  children,
  explained = false,
  hideIndicator: _hideIndicator = false,
  ...props
}: SelectPrimitive.Item.Props & {
  explained?: boolean;
  hideIndicator?: boolean;
}) {
  return (
    <SelectPrimitive.Item
      className={cn(
        "flex min-h-10 in-data-[side=none]:min-w-[calc(var(--anchor-width)+1.25rem)] cursor-pointer items-center rounded-control px-2 py-1 text-body outline-none data-selected:bg-item-picked data-disabled:pointer-events-none data-disabled:cursor-not-allowed data-highlighted:not-data-selected:bg-item-hover sm:min-h-7 pointer-coarse:min-h-11 sm:pointer-coarse:min-h-11 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        explained ? "data-disabled:text-muted-foreground" : "data-disabled:opacity-64",
        className,
      )}
      data-slot="select-item"
      {...props}
    >
      <SelectPrimitive.ItemText
        className="min-w-0 flex-1 [&_svg:not([class*='text-'])]:text-muted-foreground"
        data-slot="select-item-text"
      >
        {children}
      </SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  );
}

function SelectGroup(props: SelectPrimitive.Group.Props) {
  return <SelectPrimitive.Group data-slot="select-group" {...props} />;
}

function SelectGroupLabel(props: SelectPrimitive.GroupLabel.Props) {
  return (
    <SelectPrimitive.GroupLabel
      className="px-2 py-1.5 font-medium text-muted-foreground text-caption"
      data-slot="select-group-label"
      {...props}
    />
  );
}

export {
  Select,
  SelectTrigger,
  SelectButton,
  SelectValue,
  SelectPopup,
  SelectPopup as SelectContent,
  SelectItem,
  SelectGroup,
  SelectGroupLabel,
};
