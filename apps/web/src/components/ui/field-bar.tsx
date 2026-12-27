"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import type { ComponentProps } from "react";

import { cn } from "~/lib/utils";

import { TOUCH_FIELD_TEXT } from "./field-styles";

/**
 * One bar across a row of a dense property panel (a design's inspector), for a value made of
 * several parts: a colour's swatch, six characters and opacity; a variable's name and the press
 * that lets it go; an item of a list (a fill, a shader) with its own press at its end. 28 px tall
 * (44 under a finger)
 * on the dense field's ground, as `ScrubField` is beside it: no edge until the pointer is on it,
 * a ring while one of its parts is in hand or open. Its parts stand in it with no ground of their
 * own: `FieldBarPress`, `FieldBarInput`, a `bare` `ScrubField`, icon presses. `bare` is a bar
 * inside another bar: the same row of parts, the outer bar's ground. `holds="find"` is the field
 * a list is found by at the head of a dense column: a search sign, the typed words, the list's own
 * presses at its end.
 */
function FieldBar({
  className,
  bare = false,
  holds = "parts",
  ...props
}: ComponentProps<"span"> & {
  readonly bare?: boolean;
  readonly holds?: "parts" | "find";
}) {
  return (
    <span
      className={cn(
        "flex h-7 min-w-0 items-center text-caption text-foreground pointer-coarse:h-11",
        bare
          ? "flex-1"
          : "w-full rounded-control bg-dense-field px-0.5 transition-shadow duration-150 hover:inset-ring hover:inset-ring-border has-focus-visible:inset-ring has-focus-visible:inset-ring-ring has-data-popup-open:inset-ring has-data-popup-open:inset-ring-ring has-disabled:hover:inset-ring-0 has-aria-invalid:inset-ring has-aria-invalid:inset-ring-destructive/64",
        holds === "find" && "gap-0.5 ps-2",
        className,
      )}
      data-slot="field-bar"
      {...props}
    />
  );
}

/**
 * The press that opens what a `FieldBar` holds (a fill's editor, the variables to pick from): its
 * mark, then its name, across the bar's free room. `flush` where its first part is a sign in a
 * seat of its own, as a `ScrubField`'s label is.
 */
function FieldBarPress({
  className,
  flush = false,
  render,
  ...props
}: useRender.ComponentProps<"button"> & { readonly flush?: boolean }) {
  const defaultProps = {
    className: cn(
      "flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-control pe-1 text-start outline-none disabled:cursor-default [&_svg:not([class*='size-'])]:size-3.5 [&_svg]:shrink-0",
      !flush && "ps-2",
      className,
    ),
    "data-slot": "field-bar-press",
    type: render ? undefined : ("button" as const),
  };
  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(defaultProps, props),
    render,
  });
}

/** Words typed inside a `FieldBar` (a colour's six characters), in the bar's own type. */
function FieldBarInput({
  className,
  font = "default",
  ...props
}: ComponentProps<"input"> & { readonly font?: "default" | "mono" }) {
  return (
    <input
      className={cn(
        "h-full min-w-0 flex-1 bg-transparent px-1 text-caption text-foreground outline-none placeholder:text-muted-foreground disabled:opacity-64",
        TOUCH_FIELD_TEXT,
        font === "mono" && "font-mono tabular-nums",
        className,
      )}
      data-slot="field-bar-input"
      spellCheck={false}
      {...props}
    />
  );
}

export { FieldBar, FieldBarPress, FieldBarInput };
