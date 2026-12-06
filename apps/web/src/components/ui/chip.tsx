import { cva } from "class-variance-authority";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "~/lib/utils";
import { Badge } from "./badge";

/**
 * What a place or a work holds, said as a short code: a version (`v0.4.1`), the next release with
 * how many changes wait for it (`v0.4.2 3`), a change's number (`#13`). One look wherever a version
 * or a number stands beside its thing: the app bar, the project's places, the Board, a sheet.
 *
 * - `version`: monospace on a step of the ink; what runs there now.
 * - `next`: a dashed outline, not yet; its count stands inside the outline (`count`).
 * - `change`: a change's number, in the sans figures of the line around it.
 * - `muted`: the secondary ink, for what a place runs that is not the subject (a stage in step with
 *   production, a branch an extra stage runs, a stopped place's version).
 */
const chipVariants = cva(
  "inline-flex h-5 shrink-0 items-center gap-1 rounded-mark whitespace-nowrap",
  {
    defaultVariants: { form: "version", muted: false },
    variants: {
      form: {
        version: "bg-foreground/6 px-1.5 font-mono font-medium text-2xs",
        next: "border border-dashed border-foreground/36 px-1.5 font-mono font-medium text-2xs has-data-[slot=badge]:pe-px",
        change:
          "min-w-8 justify-center bg-foreground/6 px-1.5 font-medium text-caption tabular-nums",
      },
      muted: {
        false: "text-foreground",
        true: "text-muted-foreground",
      },
    },
  },
);

type ChipProps = Omit<ComponentProps<"span">, "children"> & {
  readonly form?: "version" | "next" | "change";
  readonly muted?: boolean;
  /** How many wait for it, inside the outline: only on `next`. */
  readonly count?: number | undefined;
  readonly children: ReactNode;
};

function Chip({
  className,
  form = "version",
  muted = false,
  count,
  children,
  ...props
}: ChipProps) {
  return (
    <span
      {...props}
      className={cn(chipVariants({ form, muted }), className)}
      data-form={form}
      data-slot="chip"
    >
      <span>{children}</span>
      {count === undefined || count === 0 ? null : <Badge count>{count}</Badge>}
    </span>
  );
}

export { Chip };
