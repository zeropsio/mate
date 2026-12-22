"use client";

import { ArrowUpRightIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "~/lib/utils";

import { Button, InlineButton } from "./button";

/**
 * The presses that act on nothing. An act has an edge (`Button`); these have none and say by one
 * sign what they do: a fold ends in ⌄ and turns it over while open, a door ends in › inside Mate,
 * in ↗ where it leaves Mate, in ⌄ where it opens over this page, and a way back starts with ‹.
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
      variant="open"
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
      tone="muted"
      {...props}
    >
      {children}
      <ChevronDownIcon aria-hidden="true" className={FOLD_SIGN} />
    </InlineButton>
  );
}

const DOOR_SIGN = { away: ArrowUpRightIcon, page: ChevronRightIcon, pop: ChevronDownIcon } as const;

/**
 * `DoorButton` in a line of text, where the way on stands by itself, as at a row's end. Inside a
 * sentence a link is only its blue words.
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
    <InlineButton tone="plain" {...props}>
      {children}
      <Sign aria-hidden="true" className="opacity-70" />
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
    <Button size={size} variant="open" {...props}>
      {to === "back" ? <ChevronLeftIcon aria-hidden="true" /> : null}
      {children}
      {Sign === null ? null : <Sign aria-hidden="true" className="size-3 opacity-70" />}
    </Button>
  );
}
