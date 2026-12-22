"use client";

import type { ComponentProps, ReactNode } from "react";

import { cn } from "~/lib/utils";

/** The one ground places stand on, side by side, 3 px (`p-0.75`) around them: 34 px tall. */
export const PLACE_GROUND =
  "rounded-control bg-(--place-switch-ground) ring-1 ring-sidebar-border [--place-switch-ground:var(--color-sidebar)]";

/** The place a person stands on, on that ground. */
export const PLACE_RAISED = "bg-popover text-foreground shadow-sm ring-1 ring-foreground/6";

/**
 * Places side by side on one ground, the one the person stands on raised: a header's way between
 * a project, its Mate and a crewmate, a pill 36 px tall with its edge. Each place is its own press
 * (a bare `Button`, a menu's or a popover's trigger) around a `PlaceSwitchItem`. A choice of one value is a segmented
 * `ToggleGroup`; a page's own sections are its tabs.
 */
export function PlaceSwitch({
  label,
  children,
}: {
  /** What the places are, as a screen reader hears it. */
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <nav
      aria-label={label}
      className={cn(
        "flex h-8.5 min-w-0 items-center gap-0.75 p-0.75 [-webkit-app-region:no-drag]",
        PLACE_GROUND,
        // The app bar's switch is a pill; the ground alone keeps the control's corner elsewhere.
        "rounded-full",
      )}
      data-slot="place-switch"
    >
      {children}
    </nav>
  );
}

/** One place: raised where the person stands, else words on the shared ground. */
export function PlaceSwitchItem({
  raised = false,
  className,
  ...props
}: ComponentProps<"span"> & { readonly raised?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 min-w-0 items-center gap-1.5 rounded-full px-2.5 text-body font-medium whitespace-nowrap transition-colors duration-150 ease-out-strong",
        raised
          ? PLACE_RAISED
          : "text-muted-foreground pointer-fine:group-hover/place:bg-sidebar-foreground/6 pointer-fine:group-hover/place:text-foreground",
        className,
      )}
      data-raised={raised ? "" : undefined}
      data-slot="place-switch-item"
      {...props}
    />
  );
}
