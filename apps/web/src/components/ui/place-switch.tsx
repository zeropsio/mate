"use client";

import { MOTION } from "@t3tools/shared/brand";
import {
  createContext,
  use,
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";

/** The one ground places stand on, side by side, 3 px (`p-0.75`) around them: 34 px tall, 40 under a finger. */
export const PLACE_GROUND =
  "rounded-control bg-(--place-switch-ground) ring-1 ring-sidebar-border [--place-switch-ground:var(--color-sidebar)]";
/** The ground's colour on the switch itself, for what its places cut out of it. */
const PLACE_GROUND_COLOR = "[--place-switch-ground:var(--color-sidebar)]";

const RAISED_SURFACE = "bg-popover shadow-sm ring-1 ring-foreground/6";
/** The place a person stands on, on that ground. */
export const PLACE_RAISED = cn(RAISED_SURFACE, "text-foreground");

const SwitchContext = createContext("");

/**
 * What a page's transition moves on its own (`foundation.css`, "places"): the switch's ground, the
 * raised surface and each place's words. The words stand still and the surface slides under them.
 * No layer holds a press: a place takes one while its transition runs.
 */
const layer = (kind: "ground" | "raised" | "words", name: string) => ({
  "data-place-layer": kind,
  style: { "--place-layer": `place-${name.replace(/[^\w-]+/g, "-")}` } as CSSProperties,
});

/**
 * On a switch that stands while its person goes from one of its places to another, the raised
 * surface slides from the one to the other. Where a page's transition carries it, that moves it.
 */
function useRaisedSlide(ground: RefObject<HTMLElement | null>): void {
  const stood = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    const items = [
      ...(ground.current?.querySelectorAll<HTMLElement>("[data-slot=place-switch-item]") ?? []),
    ];
    const now = items.find((item) => item.dataset.raised !== undefined);
    const was = items.find((item) => item.dataset.place === stood.current);
    stood.current = now?.dataset.place;
    const surface = now?.querySelector<HTMLElement>("[data-place-layer=raised]");
    if (now === undefined || was === undefined || was === now || surface == null) return;
    if (prefersReducedMotion() || getComputedStyle(surface).viewTransitionName !== "none") return;
    const [from, to] = [was.getBoundingClientRect(), now.getBoundingClientRect()];
    if (from.width === 0) return;
    surface.animate(
      [
        { left: `${from.left - to.left}px`, right: `${to.right - from.right}px` },
        { left: "0px", right: "0px" },
      ],
      { duration: MOTION.duration.slow, easing: MOTION.easing.out },
    );
  });
}

/**
 * Places side by side on one ground, the one the person stands on raised: a header's way between
 * a project, its Mate and a crewmate, a pill 36 px tall with its edge. Each place is its own press
 * (a bare `Button`, a menu's or a popover's trigger) around a `PlaceSwitchItem`. A choice of one value is a segmented
 * `ToggleGroup`; a page's own sections are its tabs.
 */
export function PlaceSwitch({
  name,
  label,
  children,
}: {
  /** The switch's own name: on two pages, one name is one switch. */
  readonly name: string;
  /** What the places are, as a screen reader hears it. */
  readonly label: string;
  readonly children: ReactNode;
}) {
  const ground = useRef<HTMLElement>(null);
  useRaisedSlide(ground);
  return (
    <nav
      aria-label={label}
      className={cn(
        "relative isolate flex h-8.5 min-w-0 items-center gap-0.75 p-0.75 pointer-coarse:h-10 [-webkit-app-region:no-drag]",
        PLACE_GROUND_COLOR,
      )}
      data-slot="place-switch"
      ref={ground}
    >
      {/* The app bar's switch is a pill; the ground alone keeps the control's corner elsewhere. */}
      <span
        aria-hidden="true"
        className={cn("absolute inset-0 -z-20", PLACE_GROUND, "rounded-full")}
        {...layer("ground", name)}
      />
      <SwitchContext value={name}>{children}</SwitchContext>
    </nav>
  );
}

/** One place: raised where the person stands, else words on the shared ground. */
export function PlaceSwitchItem({
  place,
  raised = false,
  className,
  children,
  ...props
}: ComponentProps<"span"> & {
  /** Which of its switch's places it is, the same on every page that draws it. */
  readonly place: string;
  readonly raised?: boolean;
}) {
  const name = use(SwitchContext);
  return (
    <span
      className={cn(
        "tap-room relative inline-flex h-7 min-w-0 items-center rounded-full px-2.5 text-body font-medium pointer-coarse:h-8.5 pointer-coarse:px-3 pointer-coarse:text-prose whitespace-nowrap transition-colors duration-150 ease-out-strong",
        raised
          ? "text-foreground"
          : "text-muted-foreground pointer-fine:group-hover/place:bg-sidebar-foreground/6 pointer-fine:group-hover/place:text-foreground group-has-data-popup-open/place:bg-sidebar-foreground/6 group-has-data-popup-open/place:text-foreground",
        className,
      )}
      data-place={place}
      data-raised={raised ? "" : undefined}
      data-slot="place-switch-item"
      {...props}
    >
      {raised ? (
        <span
          aria-hidden="true"
          className={cn("absolute inset-0 -z-10 rounded-full", RAISED_SURFACE)}
          {...layer("raised", `${name}-raised`)}
        />
      ) : null}
      <span
        className="inline-flex min-w-0 items-center gap-1.5"
        {...layer("words", `${name}-${place}`)}
      >
        {children}
      </span>
    </span>
  );
}
