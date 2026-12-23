"use client";

import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "~/lib/utils";

import { Button, InlineButton } from "./button";

/**
 * The signs that say something opens. A fold is a grey word that ends in ⌄ and turns it over while
 * open: more of the same screen. A row that opens a page or a panel ends in ›.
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
      className={cn("group/fold", className)}
      size={size}
      variant="ghost-muted"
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

/** The › at the end of a row that opens a page or a panel of Mate, in the rows' end column. */
export function OpensSign({ className }: { readonly className?: string }) {
  return (
    <ChevronRightIcon
      aria-hidden="true"
      className={cn("pointer-events-none size-4 shrink-0 text-muted-foreground", className)}
    />
  );
}
