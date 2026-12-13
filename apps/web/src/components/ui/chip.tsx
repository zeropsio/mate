import { cva } from "class-variance-authority";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "~/lib/utils";
import { Badge } from "./badge";
import { stopInk, type StopGlyphTone, type StopIndex } from "./stops";

/**
 * What a place or a work holds, said as a short code: a version (`v0.4.1`), the next release with
 * how many changes wait for it (`v0.4.2 3`), a change's number (`#13`). One look wherever a version
 * or a number stands beside its thing: the app bar, the project's places, the Board, a sheet.
 *
 * - `version`: monospace on a step of the ink; what runs there now.
 * - `next`: a dashed outline, not yet; its count stands inside the outline (`count`).
 * - `change`: a change's number, in the sans figures of the line around it; with `ink`, in its
 *   phase's ink (`stopInk`), as its stop's glyph wears it.
 * - `mark`: what a work is known by before it has a number, a glyph on the number's own ground
 *   and footprint, so the number takes its place without moving what stands beside it.
 * - `muted`: the secondary ink, for what a place runs that is not the subject (a stage in step with
 *   production, a branch an extra stage runs, a stopped place's version).
 */
const chipVariants = cva("inline-flex shrink-0 items-center gap-1 rounded-mark whitespace-nowrap", {
  defaultVariants: { form: "version", muted: false, size: "md" },
  variants: {
    size: {
      md: "h-5",
      lg: "h-6",
    },
    form: {
      version: "bg-foreground/6 px-1.5 font-mono font-medium text-2xs",
      next: "border border-dashed border-foreground/36 px-1.5 font-mono font-medium text-2xs has-data-[slot=badge]:pe-px",
      change: "min-w-8 justify-center bg-foreground/6 font-medium tabular-nums",
      mark: "min-w-8 justify-center bg-foreground/6 [&_svg]:size-3.5",
    },
    muted: {
      false: "text-foreground",
      true: "text-muted-foreground",
    },
  },
  compoundVariants: [
    { form: "change", size: "md", className: "px-1.5 text-caption" },
    { form: "change", size: "lg", className: "px-2 text-line" },
    { form: "mark", size: "lg", className: "[&_svg]:size-4" },
  ],
});

type ChipProps = Omit<ComponentProps<"span">, "children"> & {
  readonly form?: "version" | "next" | "change" | "mark";
  readonly muted?: boolean;
  /** `lg`: 24 px high, a change's number at the head of its sheet. */
  readonly size?: "md" | "lg";
  /** The stop a change stands at, and how: its number takes that phase's ink. */
  readonly ink?: { readonly stop: StopIndex; readonly tone?: StopGlyphTone } | undefined;
  /** How many wait for it, inside the outline: only on `next`. */
  readonly count?: number | undefined;
  readonly children: ReactNode;
};

function Chip({
  className,
  form = "version",
  muted = false,
  size = "md",
  ink,
  count,
  children,
  ...props
}: ChipProps) {
  return (
    <span
      {...props}
      className={cn(
        chipVariants({ form, muted, size }),
        ink === undefined ? null : stopInk(ink.stop, ink.tone),
        className,
      )}
      data-form={form}
      data-slot="chip"
    >
      <span>{children}</span>
      {count === undefined || count === 0 ? null : <Badge count>{count}</Badge>}
    </span>
  );
}

export { Chip };
