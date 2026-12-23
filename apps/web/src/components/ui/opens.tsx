"use client";

import { ArrowUpRightIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "~/lib/utils";

import { Button, InlineButton } from "./button";

/**
 * Presses that say by a sign what they open: a fold ends in ⌄ and turns it over while open, a door
 * ends in › inside Mate, in ↗ where it leaves Mate, in ⌄ where it opens over this page, and a way
 * back starts with ‹. The sign is on top of the edge every press has, never instead of it.
 */
const FOLD_SIGN =
  "transition-[rotate] duration-200 ease-out-strong group-aria-expanded/fold:rotate-180 motion-reduce:transition-none";

/** Opens and folds more of the same screen. `open` where the caller holds it; a `CollapsibleTrigger` sets its own. */
export function FoldButton({
  children,
  className,
  open,
  size = "sm",
  ...props
}: Omit<ComponentProps<typeof Button>, "variant"> & { readonly open?: boolean }) {
  return (
    <Button
      {...(open === undefined ? {} : { "aria-expanded": open })}
      className={cn("group/fold text-muted-foreground hover:text-foreground", className)}
      size={size}
      variant="ghost"
      {...props}
    >
      {children}
      <ChevronDownIcon aria-hidden="true" className={cn("size-3.5", FOLD_SIGN)} />
    </Button>
  );
}

/** `FoldButton` in a line of text, at the text's size. */
export function InlineFold({
  children,
  className,
  open,
  ...props
}: Omit<ComponentProps<typeof InlineButton>, "tone"> & { readonly open?: boolean }) {
  return (
    <InlineButton
      {...(open === undefined ? {} : { "aria-expanded": open })}
      className={cn("group/fold", className)}
      tone="act"
      {...props}
    >
      {children}
      <ChevronDownIcon aria-hidden="true" className={FOLD_SIGN} />
    </InlineButton>
  );
}

const DOOR_SIGN = { away: ArrowUpRightIcon, page: ChevronRightIcon, pop: ChevronDownIcon } as const;

/**
 * `DoorButton` in a line of text.
 */
export function InlineDoor({
  children,
  to = "page",
  ...props
}: Omit<ComponentProps<typeof InlineButton>, "tone"> & {
  readonly to?: "page" | "away" | "pop";
}) {
  const Sign = DOOR_SIGN[to];
  return (
    <InlineButton tone="act" {...props}>
      {children}
      <Sign aria-hidden="true" className="opacity-70" />
    </InlineButton>
  );
}

/** The › of a row or a title that opens a page or a panel of Mate: at the row's end, or on the title's. */
export function OpensSign({ className }: { readonly className?: string }) {
  return (
    <ChevronRightIcon
      aria-hidden="true"
      className={cn("pointer-events-none size-4 shrink-0 text-muted-foreground", className)}
    />
  );
}

/** A name or a title that opens what it names: its own ink, its › behind it, cut before the ›. */
export function NameDoor({
  children,
  ...props
}: Omit<ComponentProps<typeof InlineButton>, "tone">) {
  return (
    <InlineButton tone="plain" {...props}>
      <span className="min-w-0 truncate">{children}</span>
      <OpensSign className="self-center" />
    </InlineButton>
  );
}

/** Leads elsewhere: `to` a page or panel of Mate, `away` from it, a `pop` or drawer over this page, or `back`. */
export function DoorButton({
  children,
  size = "sm",
  to = "page",
  ...props
}: Omit<ComponentProps<typeof Button>, "variant"> & {
  readonly to?: "page" | "away" | "pop" | "back";
}) {
  const Sign = to === "back" ? null : DOOR_SIGN[to];
  return (
    <Button size={size} variant="ghost" {...props}>
      {to === "back" ? <ChevronLeftIcon aria-hidden="true" /> : null}
      {children}
      {Sign === null ? null : <Sign aria-hidden="true" className="size-3 opacity-70" />}
    </Button>
  );
}
